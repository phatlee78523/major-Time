# Tài khoản & Lịch sử — module cho tool âm thanh (Whisper STT)

Module FastAPI độc lập, cắm được vào project `whisper_stt` có sẵn. Gồm 3 phần:

- **Xác thực** — đăng ký, đăng nhập, đổi mật khẩu, access + refresh token (JWT)
- **Phân quyền** — `admin` / `user`, admin quản lý toàn bộ tài khoản
- **Lịch sử transcript** — mỗi user chỉ thấy bản ghi của mình, admin thấy tất cả

Trạng thái: 38 test pass, đã smoke test trên server thật (SQLite + uvicorn).

---

## Chạy thử trong 2 phút

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Sinh khóa và dán vào JWT_SECRET trong .env:
python -c "import secrets; print(secrets.token_urlsafe(48))"

# Tạo admin đầu tiên
python -m app.seed_admin --email admin@example.com --password 'MatKhauManh123'

uvicorn app.main:app --reload
```

Mở http://127.0.0.1:8000/docs để bấm thử toàn bộ API.

> Thiếu `JWT_SECRET` thì app **cố tình** không khởi động được — để không ai vô tình chạy production bằng khóa mặc định.

---

## Cấu hình

Tất cả đọc từ `.env` (xem `.env.example`):

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `JWT_SECRET` | *(bắt buộc)* | Không có giá trị mặc định |
| `DATABASE_URL` | `sqlite:///./whisper_stt.db` | Xem dòng TiDB bên dưới |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `14` | |
| `CORS_ORIGINS` | `*` | Danh sách cách nhau bằng dấu phẩy |
| `ALLOW_PUBLIC_REGISTRATION` | `true` | `false` = chỉ admin tạo được tài khoản |

Nối vào **TiDB Cloud** (khớp Deploy Guide bạn đang làm):

```
DATABASE_URL=mysql+pymysql://<user>:<pass>@<host>:4000/<db>?ssl_verify_cert=true&ssl_verify_identity=true
```

Bảng được tạo tự động lúc khởi động. Khi schema bắt đầu thay đổi thì chuyển sang Alembic — `create_all` không xử lý migration.

---

## API

### Xác thực — `/api/auth`

| Method | Path | Quyền | Việc |
|---|---|---|---|
| POST | `/register` | công khai | Đăng ký (luôn ra role `user`) |
| POST | `/login` | công khai | Form `username` + `password` → cặp token |
| POST | `/refresh` | công khai | Refresh token → access token mới |
| GET | `/me` | đã đăng nhập | Thông tin bản thân |
| PATCH | `/me` | đã đăng nhập | Đổi họ tên |
| POST | `/change-password` | đã đăng nhập | Đổi mật khẩu, trả token mới |

### Quản lý tài khoản — `/api/users` (chỉ admin)

| Method | Path | Việc |
|---|---|---|
| GET | `` | Danh sách: `?q=` `?role=` `?is_active=` `?limit=` `?offset=` |
| POST | `` | Tạo tài khoản, chỉ định được role |
| GET | `/{id}` | Chi tiết |
| PATCH | `/{id}` | Đổi `role` / `is_active` |
| POST | `/{id}/reset-password` | Đặt lại mật khẩu hộ user |
| DELETE | `/{id}` | Xoá user (transcript xoá theo) |

### Lịch sử transcript — `/api/transcripts`

| Method | Path | Việc |
|---|---|---|
| GET | `` | Lịch sử của mình. Admin thấy tất cả, lọc thêm `?user_id=` |
| POST | `` | Lưu một lần chạy Whisper |
| GET | `/{id}` | Chi tiết |
| PATCH | `/{id}` | Sửa nội dung / trạng thái |
| DELETE | `/{id}` | Xoá |

Bộ lọc: `?q=` (tìm trong tên file **và** nội dung), `?status=pending|processing|done|failed`.

---

## Ghép vào `whisper_stt`

**1.** Copy thư mục `app/` sang project, hoặc gộp vào package sẵn có.

**2.** Gắn router vào FastAPI app hiện tại:

```python
from app.routers import auth, transcripts, users

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(transcripts.router)
```

**3.** Bọc endpoint transcribe sẵn có bằng dependency đăng nhập, rồi ghi lịch sử:

```python
from app.core.deps import CurrentUser, DbSession
from app.models import Transcript, TranscriptStatus

@app.post("/api/transcribe")
def transcribe(
    current_user: CurrentUser,          # <- chưa đăng nhập là 401, bị khoá là 403
    db: DbSession,
    file: UploadFile = File(...),
):
    row = Transcript(
        user_id=current_user.id,
        filename=file.filename,
        status=TranscriptStatus.PROCESSING,
    )
    db.add(row); db.commit(); db.refresh(row)

    try:
        result = whisper_model.transcribe(...)     # code Whisper sẵn có của bạn
        row.text = result["text"]
        row.language = result.get("language")
        row.status = TranscriptStatus.DONE
    except Exception as exc:
        row.status = TranscriptStatus.FAILED
        row.error_message = str(exc)[:1024]
        raise
    finally:
        db.add(row); db.commit()

    return {"transcript_id": row.id, "text": row.text}
```

Cần chặn riêng cho admin thì dùng `AdminUser` thay cho `CurrentUser`.

---

## Những chỗ đã xử lý sẵn

- **`token_version`** — đổi mật khẩu, bị admin khoá, bị đổi quyền, hoặc bị reset mật khẩu đều làm mọi token đã phát hết hiệu lực **ngay**, kể cả trên thiết bị khác. Không cần blacklist token.
- **Chống tự khoá mình ra ngoài** — admin không tự gỡ quyền / khoá / xoá chính mình được, và không xoá được admin đang hoạt động cuối cùng.
- **Không lộ email nào có trong hệ thống** — sai mật khẩu và email không tồn tại trả về cùng một thông báo, và vẫn chạy bcrypt một lần để thời gian phản hồi không khác nhau.
- **Transcript của người khác trả 404 chứ không phải 403** — không xác nhận id đó có tồn tại.
- **Giới hạn 72 byte của bcrypt** — chặn ở schema thay vì để bcrypt âm thầm cắt mất phần đuôi (hai mật khẩu dài khác nhau có thể trùng hash).
- **Xoá user bằng cascade phía Python** — một số bản TiDB parse `FOREIGN KEY` nhưng không thực thi `ON DELETE CASCADE`; làm ở tầng ORM thì đúng trên mọi backend.
- **Email chuẩn hoá về chữ thường** khi đăng ký và đăng nhập.

---

## Test

```bash
pip install -r requirements-dev.txt
pytest -q
```

---

## Còn thiếu (chưa làm, cần thì bảo)

- Quên mật khẩu qua email
- Quota theo phút audio / số file mỗi user (bạn đã bỏ chọn phần này)
- Alembic migration
- Rate limit endpoint đăng nhập
