# Demo Flutter Mobile: Travel Planner

Tài liệu này hướng dẫn tạo một Flutter app mới, cấu hình môi trường rồi lần theo code của ứng dụng Travel Planner trong `apps/mobile`. Ứng dụng chỉ chạy trên Android/iOS và dùng API hiện có; không cần sửa web hoặc server.

## 1. Chuẩn bị môi trường

Cài Flutter stable, Android Studio/Android SDK cho Android, và Xcode cho iOS. Kiểm tra cấu hình:

```sh
flutter doctor -v
flutter --version
```

Project dùng Dart `>=3.13.0 <4.0.0` và Flutter `>=3.47.0` (xem `pubspec.yaml`). Nếu máy đang dùng Flutter cũ hơn, nâng Flutter trước khi chạy `pub get`.

## 2. Tạo project Flutter từ đầu

Ví dụ tạo một skeleton cùng loại với app hiện tại:

```sh
flutter create --org com.travelplanner --project-name travel_planner_flutter travel_planner_flutter
cd travel_planner_flutter
```

Flutter tạo `lib/main.dart`, `android/`, `ios/`, test mẫu và cấu hình package. Trong project thực tế này, Expo React Native cũ đã được lưu tại `apps/mobile-react-native.zip`; `apps/mobile` là Flutter app.

## 3. Setup project hiện tại

Từ root repository:

```sh
cd apps/mobile
flutter pub get
flutter analyze
```

Dependencies chính trong `pubspec.yaml`:

- `http`: HTTP client dùng trong `ApiClient`.
- `flutter_secure_storage`: lưu session/draft nhạy cảm bằng native secure storage.
- `app_links`: nhận custom-scheme links khi app mở hoặc chạy nền.
- `supabase_flutter`: auth/OAuth tùy cấu hình.
- `image_picker`: chọn/chụp ảnh hóa đơn.
- `share_plus` và `url_launcher`: chia sẻ file/link và mở URL ngoài.

### Chạy với API local

Android emulator truy cập máy host qua `10.0.2.2`; iOS simulator dùng `localhost`:

```sh
# Android emulator
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3001

# iOS simulator
flutter run --dart-define=API_BASE_URL=http://localhost:3001
```

Thiết bị thật cần địa chỉ LAN của máy chạy API và cùng mạng Wi-Fi. Không đưa thông tin đăng nhập hoặc secret vào `--dart-define`.

### Chạy với API production

```sh
flutter run --dart-define=API_BASE_URL=https://travel-planner-api.travan-it-96.workers.dev
```

Release build bắt buộc HTTPS; app kiểm tra điều này trong `ApiClient`. Không dùng production cho test tự động có thể tạo dữ liệu, tiêu quota model, hoặc gửi email.

### Cấu hình Supabase tùy chọn

Mặc định app dùng local email/password auth của API. Nếu môi trường đã cấu hình Supabase và callback URL được cho phép trong Supabase, chạy:

```sh
flutter run \
  --dart-define=API_BASE_URL=https://travel-planner-api.travan-it-96.workers.dev \
  --dart-define=AUTH_PROVIDER=supabase \
  --dart-define=SUPABASE_URL=https://your-project.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=your-public-anon-key
```

Chỉ dùng public anon/publishable key trên client; không đặt service-role key trong mobile app. Callback scheme hiện dùng `travelplanner://auth-callback` và `travelplanner://auth-reset`.

## 4. Chạy demo chức năng

```sh
flutter run --dart-define=API_BASE_URL=https://travel-planner-api.travan-it-96.workers.dev
```

Đăng nhập bằng tài khoản test được cấp cho môi trường phù hợp, hoặc tạo tài khoản nếu môi trường cho phép. Sau đó có thể mở Planner để tạo itinerary qua API, xem Trips/Saved, Explore và itinerary detail. Các màn hình workspace, expenses, bills, revisions, translations và notifications cần dữ liệu/tài khoản có quyền tương ứng.

Để mở itinerary chia sẻ, vào Guides → Open a public itinerary và dán share link hoặc token do chủ itinerary cung cấp. App gọi endpoint public share của API; token được kiểm tra định dạng và không ghi vào local storage. Project không đóng gói itinerary mẫu hay giá giả. Server hiện không có endpoint cấp demo itinerary công khai.

## 5. Cấu trúc code

```text
lib/
  main.dart                 Khởi tạo app, auth state, navigation và deep links
  api_client.dart           Ranh giới HTTP/API dùng chung
  app_language.dart         Lựa chọn/ngôn ngữ giao diện
  auth/                     Auth, secure storage, recovery và deep links
  planner/                  Form planner, draft, request history, retry
  discovery/                Explore và comparison
  trips/                    Itinerary, workspace, bills, finance, share...
  notifications_screen.dart Notifications
```

`main.dart` là composition root: khởi tạo Flutter, khôi phục language/auth, cấu hình Supabase tùy chọn và nối app links. Feature screens được tách thành file theo trách nhiệm; các màn hình nhận API/service qua constructor để code có thể thay bằng fake trong widget tests.

## 6. Lần theo một request từ UI tới API

Ví dụ xem itinerary được chia sẻ:

1. `main.dart` hiển thị `ItineraryShareScreen` từ Guides.
2. `shared_itinerary_link.dart` chỉ chấp nhận token hợp lệ hoặc link dạng được hỗ trợ.
3. `itinerary_share_screen.dart` gọi `ApiClient.get('/api/itinerary/shared/{token}')`.
4. `api_client.dart` ghép path với `API_BASE_URL`, thêm Bearer token chỉ khi endpoint cần auth, parse JSON và chuyển lỗi thành `ApiException`.
5. Màn hình dùng payload từ API để render; không có danh sách destination hoặc lịch trình hardcode trong Flutter.

Ví dụ API client dùng singleton:

```dart
final api = ApiClient.instance;
final itinerary = await api.get(
  '/api/itinerary/shared/${Uri.encodeComponent(token)}',
);
```

Dùng `Uri.encodeComponent` cho path parameter. Không log access token, recovery token, password hoặc response nhạy cảm.

## 7. Pattern đang được áp dụng

### Feature-by-responsibility

Code chia theo feature (`auth/`, `planner/`, `trips/`, `discovery/`) thay vì gom mọi màn hình vào một file. `main.dart` chỉ nối dependency, route/tab và state cấp app.

### API boundary / client adapter

`ApiClient` gom base URL, headers, bearer auth, refresh, timeout/error parsing vào một điểm. Feature không tự dựng HTTP header và không hardcode API origin. Điều này giúp fake API trong test và đổi môi trường qua `--dart-define`.

### Constructor injection

Screen/service nhận `ApiClient` hoặc `AuthService` qua constructor (ví dụ `ItineraryShareScreen`, `PasswordResetScreen`). Production dùng implementation thật; widget test truyền fake. Tránh tạo network client mới trong từng widget.

### Repository/service boundary cho auth

`AuthService` che khác biệt giữa local API auth và Supabase auth. UI gọi các hành động như `signIn`, `requestPasswordReset`, không biết chi tiết refresh/session serialization. Supabase storage được bọc bởi `SupabaseSecureStorage`.

### State lifecycle và async safety

Screen dùng `StatefulWidget` khi cần loading/error/form state; dispose `TextEditingController` và subscription/timer. Sau `await`, kiểm tra `mounted` trước `setState`. Request history polling bị giới hạn theo trạng thái màn hình và revision để response cũ không ghi đè state mới.

### Secure-by-default handling

Session/draft nhạy cảm dùng OS-backed secure storage; share/recovery tokens không persist vào storage. API release chỉ cho phép HTTPS. UI lỗi auth dùng thông điệp chung để không tiết lộ email/tài khoản tồn tại.

### Idempotency và retry có xác nhận

Planner retry dùng idempotency key được kiểm tra; thao tác retry hiển thị xác nhận trước khi gọi API. Đây là cách tránh gửi trùng request khi người dùng bấm lại hoặc mạng chập chờn.

## 8. Build và đo artifact

```sh
# Android APK
flutter build apk --release \
  --dart-define=API_BASE_URL=https://travel-planner-api.travan-it-96.workers.dev

# Android App Bundle
flutter build appbundle --release \
  --dart-define=API_BASE_URL=https://travel-planner-api.travan-it-96.workers.dev

# iOS release (cần signing để phân phối thiết bị)
flutter build ios --release --no-codesign \
  --dart-define=API_BASE_URL=https://travel-planner-api.travan-it-96.workers.dev
```

Artifact Android nằm tại `build/app/outputs/flutter-apk/app-release.apk` và `build/app/outputs/bundle/release/app-release.aab`. Để so sánh công bằng, dùng cùng máy, cùng trạng thái cache (clean hoặc incremental), cùng cấu hình release/ABI và ghi thời gian, dung lượng file, commit và lệnh build. Kết quả trước đây trong README là một phép đo clean build của project này; hiệu năng build không tự chứng minh độ ổn định runtime.

## 9. Kiểm tra code

```sh
flutter analyze
flutter test
```

`flutter test` dùng fake service/API; không cần gọi production. Root repo có các gate riêng cho web/server, nhưng tài liệu này chỉ hướng dẫn client Flutter. Khi thay đổi logic auth/data, bổ sung test cho lỗi mạng, 401/refresh, token không hợp lệ, loading/unmounted state và quyền truy cập.

## 10. Checklist khi thêm feature

1. Xác định endpoint/DTO hiện có; không tạo dữ liệu mẫu giả để thay backend.
2. Thêm hoặc sửa màn hình trong thư mục feature tương ứng.
3. Gọi API qua `ApiClient`; truyền dependency qua constructor.
4. Xử lý loading, lỗi, empty state, retry và quyền trên cả UI lẫn API.
5. Không lưu secret/token ngoài secure storage; không ghi token vào log.
6. Thêm widget/unit test với fake API; chạy `flutter analyze` và `flutter test`.
7. Kiểm tra `git diff` để chắc chắn không có thay đổi ngoài mobile khi task yêu cầu giữ web/server nguyên trạng.

## 11. Những giới hạn cần biết

- Đây là Flutter mobile app, không build Flutter Web.
- Itinerary demo web là dữ liệu tĩnh; app không sao chép dữ liệu đó vì app dùng nội dung từ API.
- Local-auth Google linking hiện phụ thuộc API cookie-bound của web; native linking cần API contract/config bổ sung.
- HTTPS universal links cần association file/domain config từ host. Custom scheme hoạt động riêng.
- Email reset local-auth hiện gửi URL web; có thể dán recovery token vào màn hình native. Native email-link flow cần domain/redirect setup.
