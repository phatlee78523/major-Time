# Whisper STT — website hoàn chỉnh cho tool âm thanh

Bọc tool chuyển giọng nói thành văn bản thành một web app đầy đủ: tải file lên, theo dõi tiến độ, xem/sửa bản ghi, quản lý tài khoản và phân quyền.

Backend FastAPI + frontend thuần (không cần build step, không cần npm). Chạy một lệnh `uvicorn` là có cả API lẫn giao diện.

**Đã kiểm chứng:** 104 test Python + 27 kiểm tra giao diện chạy trên Chromium thật (đăng ký → tải lên → xử lý → sửa → phân quyền → 404), 0 lỗi JavaScript, 0 traceback phía server.

---

## Chạy thử trong 2 phút

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pip install faster-whisper          # engine chuyển giọng nói

cp .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"   # dán vào JWT_SECRET

python -m app.seed_admin --email admin@example.com --password 'MatKhauManh123'
uvicorn app.main:app --reload
```

Mở http://127.0.0.1:8000 — giao diện web.
Mở http://127.0.0.1:8000/docs — API docs để bấm thử.

> Thiếu `JWT_SECRET` thì app **cố tình** không khởi động được, để không ai vô tình chạy production bằng khóa mặc định.

Chưa cài `faster-whisper` app vẫn chạy: trang chủ hiện banner "Chưa sẵn sàng" và endpoint tải lên trả 503 kèm hướng dẫn cài, thay vì nhận file rồi mới báo lỗi.

---

## Kiến trúc

```
app/                        BACKEND
  config.py                 Cấu hình từ .env
  database.py               Engine + session SQLAlchemy
  models/                   Bảng: User, Transcript
  schemas/                  Pydantic vào/ra
  core/
    security.py             bcrypt + JWT
    deps.py                 Dependency: lấy user, chặn quyền
  services/                 ← Nghiệp vụ, không biết gì về HTTP
    transcription.py        Adapter Whisper (đổi engine chỉ sửa file này)
    storage.py              Lưu file, chặn dung lượng và định dạng
    jobs.py                 Hàng đợi chạy nền
  routers/                  ← HTTP, không chứa nghiệp vụ
    auth.py  users.py  transcripts.py  transcribe.py

web/                        FRONTEND — 4 tầng, tầng dưới không biết tầng trên
  assets/css/
    tokens.css              Biến thiết kế (đổi màu toàn app chỉ sửa file này)
    base.css                Reset + typography
    layout.css              Khung: sidebar, topbar, responsive
    components.css          Card, nút, form, bảng, toast, modal
  js/
    core/                   ← Hạ tầng, không biết gì về nghiệp vụ
      http.js               fetch + tự làm mới token + chuẩn hóa lỗi
      router.js             Hash router + hủy request khi chuyển trang
      poll.js               Hỏi lại có backoff, dừng khi tab ẩn
      storage.js  events.js  format.js  config.js
    services/               ← Gọi API, mỗi resource một file
      auth.service.js  users.service.js  transcripts.service.js
    store/session.js        Nguồn sự thật về "ai đang đăng nhập"
    ui/                     ← Thành phần dùng lại
      dom.js                h() — mọi text đi qua textContent
      shell.js  widgets.js  toast.js  modal.js  theme.js  icons.js
    views/                  ← Trang, ghép services + ui
      login.js  studio.js  history.js  detail.js  profile.js  users.js
    app.js                  Định tuyến + chặn quyền
```

Quy tắc: **view không bao giờ gọi `fetch` trực tiếp, không bao giờ biết URL**. Đổi đường dẫn API chỉ sửa trong `services/`. Đổi cách gắn token chỉ sửa `core/http.js`.

---

## API

### `/api/auth`
| Method | Path | Quyền | Việc |
|---|---|---|---|
| POST | `/register` | công khai | Đăng ký (luôn ra role `user`) |
| POST | `/login` | công khai | Form `username`+`password` → cặp token |
| POST | `/refresh` | công khai | Refresh token → access token mới |
| GET · PATCH | `/me` | đăng nhập | Xem / sửa hồ sơ |
| POST | `/change-password` | đăng nhập | Đổi mật khẩu, trả token mới |

### `/api/users` — chỉ admin
| Method | Path | Việc |
|---|---|---|
| GET | `` | Danh sách: `?q=` `?role=` `?is_active=` `?limit=` `?offset=` |
| POST | `` | Tạo tài khoản, chỉ định role |
| GET · PATCH · DELETE | `/{id}` | Xem / đổi role, khoá / xoá |
| POST | `/{id}/reset-password` | Đặt lại mật khẩu hộ |

### `/api/transcripts`
| Method | Path | Việc |
|---|---|---|
| GET | `` | Lịch sử của mình. Admin thấy tất cả, lọc `?user_id=` |
| POST | `` | Lưu kết quả thủ công |
| GET · PATCH · DELETE | `/{id}` | Xem / sửa / xoá |
| GET | `/{id}/audio` | Phát lại file gốc |

Lọc: `?q=` (tìm trong tên file **và** nội dung), `?status=pending\|processing\|done\|failed`.

### `/api/transcribe`
| Method | Path | Việc |
|---|---|---|
| GET | `/status` | Engine đã sẵn sàng chưa (frontend hỏi trước khi cho tải lên) |
| POST | `` | Tải audio lên → trả `202` kèm bản ghi `pending`, xử lý chạy nền |

---

## Cấu hình

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `JWT_SECRET` | *(bắt buộc)* | Không có mặc định |
| `DATABASE_URL` | `sqlite:///./whisper_stt.db` | Xem TiDB bên dưới |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `14` | |
| `ALLOW_PUBLIC_REGISTRATION` | `true` | `false` = chỉ admin tạo được tài khoản |
| `CORS_ORIGINS` | `*` | Danh sách cách nhau bằng dấu phẩy |
| `UPLOAD_DIR` | `./uploads` | |
| `MAX_UPLOAD_MB` | `200` | |
| `KEEP_AUDIO_FILES` | `true` | `false` = xoá audio sau khi xử lý xong |
| `WHISPER_BACKEND` | `auto` | `auto` / `faster-whisper` / `openai-whisper` / `none` |
| `WHISPER_MODEL` | `base` | `tiny` `base` `small` `medium` `large-v3` |
| `WHISPER_DEVICE` | `cpu` | `cuda` nếu có GPU |
| `TRANSCRIPTION_WORKERS` | `1` | Đặt cao **không** nhanh hơn — Whisper ăn gần hết một lõi CPU |
| `SERVE_FRONTEND` | `true` | `false` nếu chạy frontend riêng |

**TiDB Cloud** (khớp Deploy Guide bạn đang làm):
```
DATABASE_URL=mysql+pymysql://<user>:<pass>@<host>:4000/<db>?ssl_verify_cert=true&ssl_verify_identity=true
```

---

## Ghép vào `whisper_stt` có sẵn

Copy `app/` và `web/` sang project. Nếu đã có FastAPI app riêng:

```python
from app.routers import auth, users, transcripts, transcribe

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(transcripts.router)
app.include_router(transcribe.router)
```

Muốn giữ code Whisper hiện tại thay vì adapter có sẵn: viết một class có hàm `transcribe(audio_path, language)` trả về `TranscriptionResult`, rồi khai báo trong `_ENGINES` của `app/services/transcription.py`. Không phải sửa router hay frontend.

Bảo vệ một endpoint sẵn có chỉ cần thêm dependency:

```python
from app.core.deps import CurrentUser, AdminUser

@app.post("/api/viec-gi-do")
def handler(current_user: CurrentUser):   # chưa đăng nhập → 401, bị khoá → 403
    ...
```

---

## Những chỗ đã xử lý sẵn

**Bảo mật**
- `token_version` — đổi mật khẩu, bị khoá, bị đổi quyền, bị reset mật khẩu đều làm **mọi token đã phát hết hiệu lực ngay**, kể cả trên thiết bị khác. Không cần blacklist.
- Admin không tự gỡ quyền / khoá / xoá chính mình được, và không xoá được admin đang hoạt động cuối cùng.
- Sai mật khẩu và email không tồn tại trả **cùng một thông báo**, vẫn chạy bcrypt một lần để thời gian phản hồi không khác nhau.
- Bản ghi của người khác trả **404 chứ không phải 403** — không xác nhận id đó có tồn tại.
- Đường dẫn file trên đĩa không bao giờ ra API, chỉ có cờ `has_audio`.
- Tên file được làm sạch trước khi lưu; `../../etc/passwd.mp3` không thoát ra khỏi thư mục upload.
- Giới hạn 72 byte của bcrypt chặn ở schema, thay vì để bcrypt âm thầm cắt đuôi.
- Frontend dựng DOM bằng `textContent`, không ghép chuỗi HTML — tên file chứa `<script>` chỉ hiện ra như chữ.

**Vận hành trơn**
- Tải lên đọc theo từng chunk và huỷ ngay khi vượt hạn mức — file 200 MB không bị nuốt hết vào RAM.
- Whisper chạy trong ThreadPoolExecutor giới hạn số luồng; request trả `202` ngay, không để trình duyệt treo chờ.
- Làm mới token kiểu **single-flight**: 5 request cùng dính 401 chỉ gọi `/refresh` một lần. Nếu không, 4 request sau dùng refresh token đã xoay vòng và người dùng bị đăng xuất oan.
- Chuyển trang sẽ **huỷ request của trang cũ** — dữ liệu cũ không về sau và đè lên trang mới.
- Hỏi lại trạng thái có backoff (1.5s → 15s) và **dừng hẳn khi tab bị ẩn**.
- Tìm kiếm có debounce 350ms.
- Xoá user cascade ở tầng ORM — một số bản TiDB parse `FOREIGN KEY` nhưng không thực thi `ON DELETE CASCADE`.
- Xoá file audio **sau** khi commit DB: file mồ côi ít hại hơn bản ghi trỏ tới file đã biến mất.

**Giao diện**
- Sáng/tối theo hệ điều hành, đổi tay được, không loé màu khi tải trang.
- Responsive: sidebar thu thành menu trượt dưới 900px.
- Skeleton loader thay vì spinner trắng trang.
- Kéo thả file, tiến độ tải lên thật (XHR — `fetch` không báo được tiến độ gửi lên).
- Bàn phím dùng được, `:focus-visible` chỉ hiện khi đi bằng bàn phím.
- Tôn trọng `prefers-reduced-motion`.

---

## Test

```bash
pip install -r requirements-dev.txt
pytest -q                    # 104 test
```

`tests/test_frontend.py` chạy `node --check` trên từng module ES và kiểm mọi đường dẫn import có thật — một dấu `)` thiếu làm trắng cả trang mà không test Python nào bắt được, nên nó được chặn ở đây.

---

## Còn thiếu (chưa làm, cần thì bảo)

- Quên mật khẩu qua email
- Quota theo phút audio / số file mỗi user
- Alembic migration (hiện dùng `create_all`, không xử lý được schema đổi)
- Rate limit endpoint đăng nhập
- Ghi âm trực tiếp từ trình duyệt (hiện chỉ tải file lên)
