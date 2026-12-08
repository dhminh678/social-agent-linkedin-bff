# Issue #90 — triển khai BFF và trạng thái nghiệm thu

## Phạm vi bản cập nhật

- Android repository: `dhminh678/22`, branch `feature/90-linkedin-app-links`, HEAD đã đối chiếu `fabed56fb2b814d2342bd3adcb9cc102a84e8afe`. Không sửa Android, Facebook hoặc `core/` trong đợt này.
- BFF repository: `dhminh678/social-agent-linkedin-bff`, branch sửa và commit là **`feature/90-linkedin-app-links`** theo yêu cầu mới nhất.
- Đã fetch cả hai origin. BFF `main` tại lần kiểm tra là `72d2f59`; branch #90 đã chứa `main` và commit App Links `8e64b45`. Không cần rebase hoặc force push; không merge vào main.
- Bản cập nhật này kế thừa route/fallback/security headers của `8e64b45`, sửa tính cấu hình của URI, template fingerprint, test và tài liệu. Không viết lại phần đã hoạt động.

## Hai callback khác nhau

| Chặng | URI production |
|---|---|
| LinkedIn → BFF, đăng ký Developer Portal | `https://social-agent-linkedin-bff.onrender.com/auth/linkedin/callback` |
| BFF → Android, `APP_REDIRECT_URI` | `https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback` |
| Domain verification | `https://social-agent-linkedin-bff.onrender.com/.well-known/assetlinks.json` |

Giữ provider callback trên LinkedIn Portal nếu endpoint BFF không đổi. App nhận `exchange_code` và `state`; provider `code` chỉ được BFF đổi với LinkedIn. Token/verifier/secret không xuất hiện trên URL về Android.

## Cấu hình URI và fingerprint

`src/server.js` dùng `readConfig()` từ `src/config.js`. Khi không đặt `APP_REDIRECT_URI`, giá trị mặc định là HTTPS App Link production ở bảng trên.

Người quản trị có thể override **host HTTPS** qua environment config để phục vụ môi trường khác. Path vẫn phải là `/oauth/linkedin/app-callback`, không userinfo, query hoặc fragment. URL từ request không được dùng làm redirect; không có fallback về scheme cũ.

APK hiện tại chỉ nhận domain production cố định. Override BFF sang hostname khác sẽ không tự thay đổi Android: chỉ dùng khi APK và assetlinks của môi trường đó đã khớp. Không thay domain production trong Render nếu APK hiện tại đang hoạt động.

`ANDROID_APP_LINK_SHA256_FINGERPRINTS` nhận nhiều SHA-256 phân cách dấu phẩy hoặc khoảng trắng. Giá trị được chuẩn hóa chữ hoa rồi kiểm tra định dạng trước khi phục vụ assetlinks. Package giữ `com.lttbdd.socialagent`.

`.env.example` để fingerprint trống, không gắn với khóa debug của một máy. Khi trống, server vẫn khởi động nhưng endpoint assetlinks trả 503; người vận hành phải điền chứng chỉ thật. Lấy fingerprint từ `signingReport` của APK tương ứng; Play App Signing dùng App signing certificate, không phải upload key. Giữ các fingerprint production đang dùng, bổ sung release khi đã xác định đúng chứng chỉ, không thay/xóa chỉ để khớp một máy thử.

Không đưa keystore, mật khẩu, secret hoặc token vào repository. Không thay đổi env production trong đợt sửa source này.

## Hợp đồng, fallback và bảo mật

| Tình huống | Kết quả |
|---|---|
| Provider thành công | 302 App Link với `exchange_code`, `state` |
| Người dùng hủy | 302 App Link với `error=access_denied`, `state` |
| Lỗi OAuth/thiếu provider code | `error=oauth_error`, `state`, không exchange code |
| Token exchange bị từ chối hoặc timeout | `error=exchange_failed`, `state` |
| Kho mã đầy | `error=busy`, `state`, không exchange code giả |
| State thiếu/sai/chưa đăng ký/hết hạn/callback lặp | HTTP 400, không tạo phiên hoặc redirect mới |
| Mã hết hạn/dùng lại/sai verifier/state tại token endpoint | HTTP 400, không trả token |

Giữ PKCE S256, state, TTL token trong RAM ≤60 giây, mã dùng một lần và không chuyển tiếp refresh token. Hai request lấy cùng mã chỉ một request thành công.

GET/HEAD `/oauth/linkedin/app-callback` trả trang EN/VI tĩnh, không echo query, không cookie, script hoặc analytics, không gọi token endpoint và không xác nhận đăng nhập thành công. Headers gồm no-store, no-referrer, nosniff, CSP và chống nhúng frame. Trang web không thay thế App Link verification; không ghi callback URL/code/state/token/verifier vào log.

## Trạng thái kiểm thử ngày 08/12/2026

| Kiểm tra | Trạng thái | Bằng chứng/phạm vi |
|---|---|---|
| BFF `npm test` sau sửa | PASS | 48 test, 0 failed, Node.js 24.22.3; Fake LinkedIn, local HTTP |
| BFF syntax/static check | PASS | `node --check` cho app/config/server và hai file test; `git diff --check` |
| Linter riêng | NOT RUN | package.json không khai báo script lint hoặc cấu hình linter |
| Android đối chiếu code | PASS | HTTPS autoVerify đúng host/path, onCreate/onNewIntent, kiểm tra URL/state; không sửa core/Facebook |
| Android Gradle test/lint/build trong đợt này | NOT RUN | Không có Android SDK/adb trong môi trường; không chạy lại phần Android không đổi đã được người dùng xác nhận hoạt động |
| HTTP public | PASS | App callback HTTP 200, no-store/no-referrer/nosniff; assetlinks HTTP 200, đúng package, một fingerprint đang cấu hình |
| Emulator: verified, OAuth kết nối tài khoản, đăng bài LinkedIn thật | USER CONFIRMED | Người dùng cung cấp trong task; không phải lần test lại của agent hoặc bằng chứng cho bản BFF mới sau deploy |
| Render live SHA và env production | NOT VERIFIED | Chỉ đọc endpoint public, không có phiên quản trị Render được cấp |
| OAuth thật sau triển khai bản cập nhật này | NOT RUN | Cần người quản lý deploy và kiểm tra trên APK đã verified |
| Thiết bị Android vật lý, app giả đăng ký scheme cũ | NOT RUN | Chưa có bằng chứng |
| Chứng chỉ release/Play App Signing | NOT VERIFIED | Endpoint public không chứng minh fingerprint thuộc release |
| CI branch | NOT VERIFIED | Kết quả local không thay thế workflow CI Node 22 |

Các test đã bao phủ default/override env, provider callback không đổi, redirect HTTPS, chặn request đổi đích, fallback/headers/không echo query, nhiều fingerprint, OAuth/PKCE/state/TTL/replay/concurrency. Không dùng token hoặc LinkedIn API thật trong unit test.

## Các bước người quản lý Render cần thực hiện

Không cần sửa lại cấu hình đang đúng hoặc đổi secret. Nếu chưa có quyền Render, chuyển checklist sau cho người phụ trách:

1. Chọn đúng service/repository và kiểm tra branch deploy, commit đang Live. Bản sửa nằm trên `feature/90-linkedin-app-links`; không giả định main đã chứa bản sửa.
2. Cấu hình assetlinks bằng các fingerprint đã được phép; giữ fingerprint APK hiện tại. Cài APK App Links, xác minh `verified` trước khi chuyển URI.
3. Giữ `BFF_PUBLIC_URL=https://social-agent-linkedin-bff.onrender.com` và đặt `APP_REDIRECT_URI=https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback`. Không cần thay nếu đã đúng.
4. Giữ nguyên client ID/secret hiện có. Lưu env/source có phối hợp rồi deploy commit mới. Save only chưa áp dụng env cho đến deploy kế tiếp. Phiên đăng nhập ở RAM sẽ mất khi restart, vì vậy bắt đầu phiên OAuth mới sau deploy.
5. Giữ LinkedIn Portal callback `/auth/linkedin/callback`. Kiểm tra HTTP không có dữ liệu xác thực thật:

```powershell
curl.exe -i "https://social-agent-linkedin-bff.onrender.com/healthz"
curl.exe -i "https://social-agent-linkedin-bff.onrender.com/.well-known/assetlinks.json"
curl.exe -i "https://social-agent-linkedin-bff.onrender.com/oauth/linkedin/app-callback"
```

6. Kỳ vọng health `ok`, JSON đúng package/fingerprint và fallback HTTP 200 với security headers. Không nhập token/state/exchange code thật vào các lệnh curl hoặc báo cáo; kiểm tra cả access log của proxy để tránh lưu query.
7. Mở Android → Kênh → Kết nối/reconnect LinkedIn; xác nhận trình duyệt chuyển về MainActivity và tài khoản kết nối. Thử nhánh hủy/lỗi; không dùng ADB mở URL không có phiên để thay kiểm thử OAuth.
8. Ghi nhận SHA live, thiết bị/OS/trình duyệt và kết quả đã che thông tin cá nhân. Nếu trình duyệt chỉ ở trang fallback thì chưa hoàn tất OAuth; không phục hồi scheme cũ hoặc bỏ state/PKCE.

Không redeploy hoặc xóa dữ liệu app chỉ để làm lại bằng chứng đã có. Cần kiểm tra lại OAuth khi thực sự triển khai source mới. Khi rollback, giữ source/env/APK tương thích; không khôi phục riêng một thành phần rồi coi luồng đã hoạt động.

## Phần còn lại trước khi đóng #90

- Xác nhận trên điện thoại Android vật lý: domain verified và OAuth trọn luồng qua App Link.
- Thử app test có package khác đăng ký scheme cũ trên thiết bị của nhóm; callback mới vẫn về app thật qua HTTPS, không bị chặn. App test không được thu thập/log mã hoặc token.
- Xác minh đúng fingerprint release/Play App Signing khi có APK phát hành và bổ sung env tương ứng.
- Kiểm tra commit/env production và OAuth thật sau deploy bản cập nhật BFF.
- Ghi bằng chứng vào PR/issue theo quy trình nhóm; không ghi Closes #90 hoặc đóng issue khi các mục bắt buộc còn thiếu.

## Tham khảo

- https://github.com/Bthangnguyen/Mobile-Project-/issues/90
- https://developer.android.com/training/app-links/verify-applinks
- https://developer.android.com/training/app-links/configure-assetlinks
- https://render.com/docs/deploys
- https://render.com/docs/configure-environment-variables
