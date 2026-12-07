# Issue #90 — triển khai và xác minh BFF → Android App Links

## Phạm vi và base đã kiểm tra

- Android: `dhminh678/22`, branch `feature/90-linkedin-app-links`, HEAD
  `fabed56fb2b814d2342bd3adcb9cc102a84e8afe` đúng với thông tin người dùng cung cấp.
  Không sửa lại Android hoặc hợp đồng `core/`.
- BFF: `dhminh678/social-agent-linkedin-bff`. Lần kiểm tra này, `main` vẫn chỉ có
  commit khởi tạo; source ứng dụng ở `feature/22-linkedin-bff`, base
  `6c7d90790c3939a82ce6a69693819ae51a954209`.
- Thay đổi BFF được chuẩn bị trên feature branch `feature/90-linkedin-app-links`,
  không sửa `main`, chưa commit/push/deploy hoặc đổi biến môi trường production.
- Bản vá chỉ thay cấu hình/route callback, test và tài liệu; giữ nguyên kho token RAM,
  PKCE S256, state, TTL ≤60 giây và mã dùng một lần theo ngoại lệ #88.

## Hai callback khác nhau

| Chặng | URI |
|---|---|
| LinkedIn → BFF, đăng ký trên Developer Portal | `https://social-agent-linkedin-bff.onrender.com/auth/linkedin/callback` |
| BFF → Android, `APP_REDIRECT_URI` | `https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback` |
| Xác minh domain Android | `https://social-agent-linkedin-bff.onrender.com/.well-known/assetlinks.json` |

Không đổi provider callback trên LinkedIn Portal nếu endpoint nhận code của BFF không đổi.
Android vẫn yêu cầu `exchange_code`, không nhận provider `code` như mã đổi token BFF.

## Thay đổi BFF

1. `src/config.js` tập trung đọc cấu hình, mặc định dùng HTTPS App Link đúng Android.
   Nếu env vẫn là scheme cũ, URI khác, query/fragment hoặc path sai, server từ chối
   khởi động với lỗi cấu hình cố định, không log lại giá trị nhạy cảm.
2. `src/server.js` dùng cấu hình đã kiểm tra. Env production có giá trị cũ không được
   tự động sửa; người quản trị phải chuyển cùng đợt deploy.
3. `src/app.js` dùng URI đã kiểm tra cho mọi nhánh redirect thành công/hủy/lỗi.
   Query contract không đổi. Route `GET/HEAD /oauth/linkedin/app-callback` trả HTML EN/VI
   tĩnh thay vì 404, không echo query, không script/analytics/cookie, không gọi API token.
4. Callback/response có `Referrer-Policy: no-referrer`; trang dự phòng dùng no-store,
   CSP chặn tài nguyên/script/form/frame và nosniff. Không thêm custom scheme fallback.
5. Fingerprint tiếp tục đọc từ `ANDROID_APP_LINK_SHA256_FINGERPRINTS`. Không tự thay
   chứng chỉ đã được người dùng xác minh hoặc đưa keystore/client secret vào repo.

Trang dự phòng không xác nhận thành công/thất bại OAuth và không tự thử lại mã.
Nếu trình duyệt vẫn mở trang web, cần kiểm tra hành vi App Links/Custom Tabs trên thiết bị;
không coi HTTP 200 của trang này là bằng chứng Android đã nhận callback.

## Hợp đồng và vòng đời phiên

| Tình huống | BFF trả về | Android xử lý |
|---|---|---|
| Thành công | 302 App Link, `exchange_code` + `state` | Kiểm tra phiên/state, đổi mã với verifier |
| Người dùng hủy | 302 App Link, `error=access_denied` + `state` | Hủy phiên đang chờ hợp lệ |
| Lỗi provider hoặc thiếu code | 302 App Link, `error=oauth_error` + `state` | Báo đăng nhập thất bại |
| Đổi token bị từ chối, lỗi mạng/timeout | 302 App Link, `error=exchange_failed` + `state` | Báo lỗi, không tạo tài khoản |
| Kho mã đầy | 302 App Link, `error=busy` + `state` | Báo lỗi; không có exchange code giả |
| State chưa đăng ký/thiếu/sai/hết hạn, callback lặp | HTTP 400, không redirect | Không có kết quả xác thực mới |
| Mã đổi hết hạn/dùng lại/sai verifier hoặc state | Token endpoint HTTP 400 | Đăng nhập lại; không tự khôi phục mã |

State callback được lấy khỏi kho trước khi gọi LinkedIn; mỗi phiên callback chỉ xử lý
một lần. Exchange code gắn state/challenge, được lấy khỏi kho đồng bộ trước khi trả token.
Hai request đổi cùng mã không thể cùng thành công. Token không ghi đĩa/DB và không
chuyển tiếp refresh token; không đổi luồng Facebook.

## Kết quả kiểm chứng

| Kiểm tra | Kết quả và phạm vi |
|---|---|
| Backend trước sửa | 36/36 test PASS, Node.js 24.22.3 |
| Backend sau sửa (`npm test`) | 45/45 test PASS, không gọi LinkedIn thật |
| Cú pháp JS | `node --check` PASS cho app/config/server |
| Tương thích parser Android thật | 6 kiểm tra PASS với source tại `fabed56`, Kotlin 2.3.21/JVM: thành công, hủy, lỗi provider, thiếu code, lỗi upstream và state bị thay đổi |
| Luồng BFF HTTP local + LinkedIn giả | Start → callback HTTPS → parser Android → token thành công; dùng lại mã bị từ chối |
| Endpoint public trước deploy | assetlinks HTTP 200, fingerprint khớp giá trị bên dưới; app-callback HTTP 404 |
| Android assemble/install/domain verified/ADB mở MainActivity | Người dùng báo đã xác minh trên Emulator; không phải lần chạy lại tại môi trường tạo bản vá |
| Deploy BFF và cấu hình Render | Chưa thực hiện; không có phiên quản trị Render được cấp cho môi trường này |
| OAuth LinkedIn → BFF → trình duyệt → Android thật | Chưa xác minh; test parser/local HTTP không thay thế bước này |

Kiểm tra parser dùng URL sinh từ handler BFF mới và source Android tại SHA đã nêu,
không phải parser viết lại hoặc mock. Provider/token trong phép kiểm tra đều là Fake;
không có bằng chứng LinkedIn thật cấp token từ phép kiểm tra này.

CI BFF hiện dùng Node 22; test local chạy trên Node 24.22.3. Cần chạy CI của branch
trước khi merge, không gán kết quả local cho một workflow chưa chạy.

## Áp dụng patch đúng repository

Trong repo BFF, với working tree sạch và source base đã đối chiếu:

```powershell
git fetch origin
git switch -c feature/90-linkedin-app-links origin/feature/22-linkedin-bff
git apply --check issue-90-linkedin-bff.patch
git apply issue-90-linkedin-bff.patch
npm test
```

Nếu branch đã tồn tại thì chuyển sang branch đó và đối chiếu base, không tạo đè.
Nếu `git apply --check` không khớp, dừng và kiểm tra source; không dùng `--reject`
hoặc áp dụng patch Android vào repo BFF. Không áp dụng bản vá này lên `main` trống.

## Cấu hình Render và rollout

Người quản trị kiểm tra service đúng repository, branch và Root Directory trước.
Vì BFF `main` chưa có source, không giả định Render đang deploy `main`.
Sau khi source feature branch sẵn sàng để triển khai, xác nhận các biến công khai:

```dotenv
BFF_PUBLIC_URL=https://social-agent-linkedin-bff.onrender.com
APP_REDIRECT_URI=https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback
ANDROID_APP_LINK_SHA256_FINGERPRINTS=AA:7C:6B:5D:C2:24:C4:60:6C:0D:19:7B:30:0E:1F:E8:41:3C:05:DD:50:4B:A7:B6:9F:B1:AD:3F:2C:95:25:D9
```

Giữ `LINKEDIN_MEMBER_CLIENT_ID` và `LINKEDIN_MEMBER_CLIENT_SECRET` hiện có trong Render;
không sao chép secret vào báo cáo/chat/repo. Build command có thể để trống vì không có
dependency; start command `npm start`, Node 22+ như README/CI.

Thứ tự triển khai:

1. Cài APK App Links đúng chứng chỉ. Người dùng đã báo Emulator đạt verified; kiểm tra
   lại đúng thiết bị/variant dùng OAuth thật nếu đổi APK hoặc chứng chỉ.
2. Chuẩn bị source BFF mới và env trên; lưu lại giá trị cấu hình cũ trong nơi vận hành
   phù hợp, không ghi bí mật vào repo. Thực hiện chuyển env/source có phối hợp.
3. Deploy/restart service. Bản mới với env scheme cũ sẽ không khởi động; phải sửa env,
   không bỏ validator hoặc thêm fallback để vượt lỗi cấu hình.
4. Kiểm tra `/healthz`, assetlinks và route app-callback không có mã thật:

```powershell
curl.exe -i "https://social-agent-linkedin-bff.onrender.com/healthz"
curl.exe -i "https://social-agent-linkedin-bff.onrender.com/.well-known/assetlinks.json"
curl.exe -i "https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback"
```

5. Xác nhận health `ok`, assetlinks đúng package/fingerprint, trang dự phòng HTTP 200
   cùng security headers; không dùng provider callback giả trên production để tạo
   phiên thử hoặc ghi URL có token/mã vào terminal/log.
6. Chạy OAuth thật từ Android như mục tiếp theo. Đọc log chỉ để lấy mã HTTP/trạng thái;
   rà soát cả proxy/access log để tránh lưu query code/state. Header no-referrer không
   tự xóa log của hạ tầng.

Nếu cần khôi phục, khôi phục source/env/APK tương thích thành một bộ. APK chỉ hỗ trợ
HTTPS mới sẽ không nhận callback scheme cũ; không khôi phục riêng một thành phần rồi
coi luồng đã hoạt động. Kết nối lại sau restart vì kho phiên chỉ ở RAM.

## Kiểm thử OAuth thật trên Emulator/điện thoại

1. Xác nhận domain bằng `adb shell pm get-app-links com.lttbdd.socialagent` có
   `social-agent-linkedin-bff.onrender.com: verified`.
2. Mở app → Kênh → Kết nối LinkedIn. Không dùng link ADB tự tạo để thay phiên đăng nhập.
3. Đăng nhập trên LinkedIn trong trình duyệt hệ thống và đồng ý quyền.
4. Kiểm tra provider callback đi qua `/auth/linkedin/callback`, rồi app được mở bằng
   `/oauth/linkedin/app-callback`; không hiện chooser hoặc quay về scheme cũ.
5. Xác nhận tài khoản hiển thị trong Kênh; token được lưu qua SecureTokenStore theo
   luồng Android hiện có. Không in token để chứng minh đăng nhập thành công.
6. Thử lại với ứng dụng ở nền, nhánh người dùng hủy và mạng gián đoạn. Không tạo tài
   khoản khi hủy/lỗi; nếu process mất verifier trong RAM thì đăng nhập lại.
7. Lưu video đã che thông tin tài khoản và kết quả test/verified. Không lưu callback URL
   đầy đủ, exchange code, state, verifier, client secret hay token trong bằng chứng.

Nếu trình duyệt giữ trang dự phòng, ghi nhận Android version, trình duyệt/version,
trạng thái Open supported links và bước xảy ra. Không coi test adb hoặc parser là
bằng chứng OAuth thật đã hoàn tất, không tắt state/PKCE để thử lại.

## Checklist hoàn thành #90

- [x] Code BFF mặc định và validator dùng đúng HTTPS App Link, không fallback scheme.
- [x] Thành công/hủy/lỗi giữ đúng hợp đồng query Android.
- [x] Route App Link GET/HEAD tồn tại, không lộ dữ liệu query hay tạo xác thực mới.
- [x] Giữ state/PKCE/TTL/mã một lần; test đồng thời, hết hạn và dùng lại mã.
- [x] 45 unit/integration test backend và 6 kiểm tra parser Android local PASS.
- [ ] CI branch BFF xác nhận PASS trên Node 22.
- [ ] Source/env mới đã được deploy trên Render và route public kiểm tra lại thành công.
- [ ] OAuth LinkedIn thật hoàn tất trên APK đã verified; đã thử hủy/lỗi.

## Tham khảo

- https://github.com/Bthangnguyen/Mobile-Project-/issues/90
- https://developer.android.com/training/app-links/verify-applinks
- https://developer.android.com/training/app-links/configure-assetlinks
- https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow
