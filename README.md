# LinkedIn BFF (Social Agent)

> ## Ngoại lệ Quy tắc 5 — đọc trước khi sửa code
> Dịch vụ này tồn tại theo **ngoại lệ của Quy tắc 5** trong `AGENTS.md` của repo app, đã được nhóm duyệt ở
> [issue #88](https://github.com/Bthangnguyen/Mobile-Project-/issues/88). Access token LinkedIn đi qua bộ nhớ của BFF
> trước khi về app, nên mọi thay đổi **phải giữ nguyên 4 điều kiện**:
>
> 1. **Không lưu và không log:** không ghi token xuống đĩa hay cơ sở dữ liệu; không ghi log token, `code`, `state`, `code_verifier`.
> 2. **Sống ngắn, dùng một lần:** BFF tự dọn token khỏi kho RAM khi hết 60 giây, kể cả khi không có request tiếp theo.
>    Lần đổi hợp lệ về định dạng sẽ lấy mã ra khỏi kho ngay, kể cả khi `code_verifier` sai.
> 3. **Không chuyển tiếp `refresh_token`** cho app.
> 4. **Chỉ dùng cho LinkedIn.** Facebook vẫn dùng Meta SDK trên app, không đi qua BFF.
>
> Mở rộng sang nhà cung cấp khác hoặc luồng khác (lưu token, làm mới token, logout) cần issue `contract` mới ở repo app
> và sự đồng ý của nhóm. `client_secret` và tài khoản hosting do Minh giữ; secret chỉ nằm trong
> biến môi trường của hosting, không commit.

BFF tối giản cho đăng nhập LinkedIn (Standard OAuth 2.0). `client_secret` chỉ nằm ở máy chủ này, không nằm trong APK.
Thiết kế: `docs/research-social-api.md` (Luồng B) trong repo app. Không có dependency; cần Node.js 22 trở lên (đặt `NODE_VERSION=22` trên Render, trùng với CI).

## Endpoint
| Method | Đường dẫn | Việc |
|---|---|---|
| POST | `/auth/linkedin/start` | App đăng ký `{state, code_challenge}` (phiên sống 10 phút, dùng một lần) |
| GET | `/auth/linkedin/callback` | LinkedIn chuyển về đây; BFF đổi `code` lấy token rồi 302 về app kèm `exchange_code` + `state` |
| POST | `/auth/linkedin/token` | App gửi `{exchange_code, state, code_verifier}`; nhận `{access_token, token_type, expires_in, scope}` một lần (mã sống 60 giây) |
| GET/HEAD | `/oauth/linkedin/app-callback` | Trang dự phòng EN/VI tĩnh khi trình duyệt không mở App Link; không đổi token hay echo query |
| GET | `/.well-known/assetlinks.json` | Khai báo package/chứng chỉ ký cho Android xác minh domain |
| GET | `/healthz` | Kiểm tra sống |

BFF không chuyển tiếp `refresh_token`, không có refresh/logout, không ghi log token/code/state/verifier.

## Cấu hình (biến môi trường)
| Biến | Ý nghĩa |
|---|---|
| `LINKEDIN_MEMBER_CLIENT_ID` | Client ID của App Member (công khai) |
| `LINKEDIN_MEMBER_CLIENT_SECRET` | Primary Client Secret của App Member. **Chỉ đặt trên máy chủ.** |
| `BFF_PUBLIC_URL` | URL HTTPS công khai của BFF, không có `/` cuối |
| `APP_REDIRECT_URI` | Mặc định `https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback`, khớp Android #90. Cho phép người quản trị override host HTTPS qua env; giữ path `/oauth/linkedin/app-callback`, không userinfo/query/fragment. Domain override phải khớp Manifest/URI/assetlinks của APK môi trường tương ứng. Scheme cũ bị từ chối. |
| `ANDROID_APP_LINK_SHA256_FINGERPRINTS` | SHA-256 chứng chỉ ký APK, phân cách bằng dấu phẩy/khoảng trắng. Giữ fingerprint đã xác minh, chỉ bổ sung chứng chỉ được phép sau khi đối chiếu APK. Thiếu thì endpoint assetlinks trả 503. |
| `PORT` | Mặc định 8787 |
| `TRUSTED_PROXY_HOPS` | Số proxy tin cậy đứng trước BFF, dùng để lấy IP thật từ `X-Forwarded-For` (BFF lấy phần tử thứ N tính từ cuối). **Trên Render đã đo ngày 18/11: `3`, và đây là mặc định khi có biến `RENDER`** (với `1` giới hạn tần suất không có tác dụng vì mỗi request mang một IP khác nhau; với `3`, một mạng bị 429 ở lần thứ 21 còn mạng khác vẫn dùng được). Ở nơi khác mặc định `0` (không tin `X-Forwarded-For`); muốn dùng thì tự đo lại bằng cách gửi 22 request `/start`. Nếu chạy trên Render mà giá trị là `0`, BFF in cảnh báo lúc khởi động. Chuỗi ngắn hơn số proxy đã đặt (ví dụ request đi qua ít proxy hơn) thì BFF dùng địa chỉ kết nối trực tiếp, không dùng giá trị do client tự đặt. Đặt thấp quá thì giới hạn vô hiệu; đặt cao quá thì mọi người chung một IP và dễ bị 429 nhầm. |

Redirect URL phải đăng ký ở LinkedIn Developer Portal (tab Auth của App Member): `{BFF_PUBLIC_URL}/auth/linkedin/callback`.

**Không nhầm hai callback:** LinkedIn → BFF vẫn là `https://social-agent-linkedin-bff.onrender.com/auth/linkedin/callback`.
BFF → Android là `https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback`.
Chuyển App Link không yêu cầu thay URL provider callback trên Portal nếu endpoint BFF không đổi.

## Hợp đồng callback Android (#90)

- Thành công: HTTP 302 về App Link với `exchange_code` và `state` trong query. Không đưa provider `code`, token, verifier hoặc secret lên URL trả về app.
- Hủy: HTTP 302 cùng App Link với `error=access_denied` và `state`.
- Lỗi OAuth/thiếu provider code: `error=oauth_error`; lỗi đổi token/timeout: `error=exchange_failed`; kho mã đầy: `error=busy`. Các nhánh này giữ state của phiên hợp lệ và không có exchange code.
- State sai/thiếu/hết hạn/chưa đăng ký hoặc callback lặp: HTTP 400, không tạo redirect hay gọi LinkedIn. Không tạo phiên mới chỉ từ callback bên ngoài.
- App kiểm tra phiên chờ/state rồi POST mã và PKCE verifier tới `/auth/linkedin/token`. Verifier sai, state sai, mã hết hạn/dùng lại đều bị từ chối. Hai request đồng thời chỉ một request lấy được mã.
- Trang `/oauth/linkedin/app-callback` không phải API xác thực. Trang tĩnh không phản chiếu query, không script/analytics/cookie, không tự gọi token endpoint; truy cập trang không đồng nghĩa đăng nhập thành công.
- Không có custom scheme fallback. App Links vẫn cần domain verification; state/PKCE không bị thay thế.

### Thứ tự triển khai App Links

1. Cấu hình `ANDROID_APP_LINK_SHA256_FINGERPRINTS` từ chứng chỉ ký APK thật (`.\gradlew.bat signingReport` ở repo Android); giữ các fingerprint production còn sử dụng. Kiểm tra assetlinks HTTPS/HTTP 200, đúng package và không redirect.
2. Cài APK đã có HTTPS App Link.
3. Kiểm tra domain đạt `verified` bằng `adb shell pm get-app-links com.lttbdd.socialagent`.
4. Sau đó mới chuyển `APP_REDIRECT_URI` trên Render sang HTTPS App Link và deploy source tương ứng. Không sửa provider callback trên LinkedIn Portal.
5. Bắt đầu phiên OAuth mới, đăng nhập thật, xác nhận quay lại Android và tài khoản kết nối. HTTP 200 của trang dự phòng không thay thế bước này.

`.env.example` để fingerprint trống để không gắn ứng dụng vào một khóa debug. Người vận hành phải điền giá trị thật; khi thiếu, assetlinks trả 503, không dùng fingerprint giả để vượt kiểm tra.

APK hiện tại dùng domain Render cố định. Override host ở BFF chỉ dành cho môi trường có APK và assetlinks khớp; không đổi domain production chỉ vì server cho phép cấu hình. Request `/start` hoặc `/callback` không được chọn đích redirect.

Xem [hướng dẫn triển khai và kiểm chứng #90](docs/issue-90-deployment.md).

## Chạy và test
```bash
npm test                # LinkedIn được giả lập, không cần mạng
cp .env.example .env    # điền giá trị thật (không commit)
npm run start:local     # node --env-file=.env src/server.js
# hoặc đặt biến môi trường rồi: npm start
```

## Giới hạn tần suất
- `/start`: tối đa 20 lần/phút và 20 phiên đang chờ mỗi IP; vượt thì trả `429` kèm `Retry-After: 60`. `/token`: 60 lần/phút/IP.
- Kho phiên chung tối đa 1000 mục. Kho mã đổi đầy thì callback chuyển về app với `error=busy` (không trả `exchange_code` không tồn tại).
- `/start` với `state` đang chờ bị từ chối (`409 state_in_use`), không ghi đè `code_challenge` của phiên cũ.
- IPv6 được gom theo /64 khi làm khóa giới hạn; IPv4-mapped quy về IPv4.
- Lời gọi sang LinkedIn có timeout 10 giây; quá hạn thì callback chuyển về app với `error=exchange_failed`.
- Bộ đếm nằm trong bộ nhớ của một tiến trình, giống kho phiên.
- **Rủi ro nhóm chấp nhận:** kho phiên chung 1000 chỗ, mỗi IP giữ tối đa 20 phiên trong 10 phút, nên khoảng 50 địa chỉ khác nhau vẫn có thể làm đầy kho và người khác nhận `busy`. Chỉ ảnh hưởng việc đăng nhập được hay không, không làm lộ token. Ghi nhận ở issue #88.

## Lưu ý vận hành
- Phiên và mã nằm trong **bộ nhớ một tiến trình**: chạy đúng **một instance** (serverless nhiều instance sẽ làm callback/token rơi vào instance khác). Cần nhiều instance thì đổi sang kho dùng chung (Redis).
- Hosting free có thể "ngủ": lần gọi đầu chậm; phiên start→callback phải xảy ra trên cùng instance đang chạy.
- Chỉ phục vụ qua HTTPS (app từ chối `http://`).
