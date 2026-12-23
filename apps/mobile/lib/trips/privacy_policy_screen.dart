import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_language.dart';

class PrivacyPolicyScreen extends StatelessWidget {
  const PrivacyPolicyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    String t(String en, String vi) => AppLanguage.text(context, en, vi);
    final sections = <(String, String)>[
      (
        t('Google sign-in information', 'Thông tin đăng nhập Google'),
        t(
          'The app requests openid, email and profile. It stores a Google account identifier, email and name to create or link your account. It does not receive your Google password or request access to Gmail, Drive, Calendar or contacts.',
          'Ứng dụng yêu cầu openid, email và profile. Ứng dụng lưu mã định danh tài khoản Google, email và tên để tạo hoặc liên kết tài khoản. Ứng dụng không nhận mật khẩu Google và không yêu cầu quyền truy cập Gmail, Drive, Calendar hoặc danh bạ.',
        ),
      ),
      (
        t('How Google data is used', 'Cách sử dụng dữ liệu Google'),
        t(
          'Google data is used for authentication, account display and access to your itineraries. It is not used to sell ads, sold to data brokers or used to train AI models. Google tokens are processed to verify sign-in; the app does not store them for later Google service calls.',
          'Dữ liệu Google được dùng để xác thực, hiển thị tài khoản và cho phép bạn truy cập lịch trình. Dữ liệu này không được dùng để bán quảng cáo, bán cho nhà môi giới dữ liệu hoặc huấn luyện mô hình AI. Token Google được xử lý để xác minh đăng nhập; ứng dụng không lưu token để gọi dịch vụ Google sau đó.',
        ),
      ),
      (
        t('Travel data and AI', 'Dữ liệu du lịch và AI'),
        t(
          'The app stores information you enter, including destinations, dates, budgets, preferences and generated trips. When you request an AI itinerary, your travel request is sent to the configured AI provider; production currently uses Cloudflare Workers AI. Google identifiers and OAuth tokens are not added to prompts. Avoid entering unnecessary sensitive information.',
          'Ứng dụng lưu thông tin bạn nhập như điểm đến, ngày đi, ngân sách, sở thích và chuyến đi đã tạo. Khi bạn yêu cầu lập lịch trình bằng AI, yêu cầu du lịch được gửi đến nhà cung cấp AI đang cấu hình; production hiện dùng Cloudflare Workers AI. Mã định danh Google và token OAuth không được thêm vào prompt. Tránh nhập thông tin nhạy cảm không cần thiết.',
        ),
      ),
      (
        t('Planning memory and datasets', 'Ghi nhớ lập kế hoạch và dataset'),
        t(
          'Planning memory is optional and can be disabled in your profile. Dataset preparation is off by default and requires a separate choice. Filtered JSONL exports include positively reviewed, quality-checked plans and approved spending statistics; free-text requests, identity details, names, addresses, exact dates, tokens and booking references are excluded. Export does not automatically send data to training services or retrain model weights.',
          'Ghi nhớ lập kế hoạch là tùy chọn và có thể tắt trong hồ sơ. Chuẩn bị dataset mặc định tắt và cần lựa chọn riêng. Bản xuất JSONL đã lọc chỉ gồm lịch trình được đánh giá tốt, đạt yêu cầu chất lượng và thống kê chi tiêu đã duyệt; yêu cầu tự do, thông tin định danh, tên, địa chỉ, ngày cụ thể, token và mã đặt chỗ bị loại trừ. Bản xuất không tự gửi dữ liệu đến dịch vụ huấn luyện hoặc tự huấn luyện lại model.',
        ),
      ),
      (
        t('Storage and providers', 'Lưu trữ và nhà cung cấp'),
        t(
          'The web uses Vercel, the API and AI use Cloudflare, and application data uses Supabase PostgreSQL. These providers process data needed to operate the service. The operator may access data for support and troubleshooting. Providers may process technical data under their own policies.',
          'Web sử dụng Vercel, API và AI sử dụng Cloudflare, dữ liệu ứng dụng sử dụng Supabase PostgreSQL. Các nhà cung cấp xử lý dữ liệu cần thiết để vận hành dịch vụ. Nhà vận hành có thể truy cập dữ liệu để hỗ trợ và khắc phục sự cố. Nhà cung cấp có thể xử lý dữ liệu kỹ thuật theo chính sách riêng.',
        ),
      ),
      (
        t('Cookies and retention', 'Cookie và thời hạn lưu trữ'),
        t(
          'Web access-session cookies expire after 15 minutes and refresh-session cookies last up to 30 days. A language cookie remembers the web interface preference. Accounts and trips remain available until deleted; session expiry does not delete an account or trips.',
          'Cookie phiên truy cập web hết hạn sau 15 phút và cookie làm mới phiên tồn tại tối đa 30 ngày. Cookie ngôn ngữ ghi nhớ tùy chọn giao diện web. Tài khoản và chuyến đi được giữ lại đến khi bị xóa; phiên hết hạn không xóa tài khoản hoặc chuyến đi.',
        ),
      ),
      (
        t(
          'Your choices and deletion requests',
          'Lựa chọn và yêu cầu xóa dữ liệu',
        ),
        t(
          'You can sign out or revoke the app’s access from your Google Account connections. Revoking Google access does not delete your app account, trips or existing sessions. Contact the operator for deletion or access help; ownership is verified before requests are handled. Copies may remain in backups under provider retention cycles.',
          'Bạn có thể đăng xuất hoặc thu hồi quyền truy cập của ứng dụng trong phần kết nối Tài khoản Google. Thu hồi quyền Google không xóa tài khoản ứng dụng, chuyến đi hoặc phiên hiện có. Liên hệ nhà vận hành để yêu cầu xóa dữ liệu hoặc hỗ trợ truy cập; quyền sở hữu sẽ được xác minh trước khi xử lý. Bản sao có thể còn trong bản sao lưu theo chu kỳ lưu trữ của nhà cung cấp.',
        ),
      ),
    ];
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          t(
            'Privacy — Horizon Travel Planner',
            'Quyền riêng tư — Horizon Travel Planner',
          ),
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        Text(t('Updated November 10, 2026', 'Cập nhật ngày 10/11/2026')),
        const SizedBox(height: 12),
        Text(
          t(
            'Horizon Travel Planner is operated by Trà Nguyễn Thị Vân. This page explains data processed when you use the app and sign in with Google.',
            'Horizon Travel Planner do Trà Nguyễn Thị Vân vận hành. Trang này giải thích dữ liệu được xử lý khi bạn dùng ứng dụng và đăng nhập bằng Google.',
          ),
        ),
        for (final section in sections) ...[
          const SizedBox(height: 20),
          Text(section.$1, style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          Text(section.$2),
        ],
        const SizedBox(height: 20),
        Text(
          t('Data requests and support', 'Yêu cầu dữ liệu và hỗ trợ'),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 6),
        const SelectableText('travan.it.96@gmail.com'),
        TextButton(
          onPressed: () => launchUrl(
            Uri.parse('https://myaccount.google.com/connections'),
            mode: LaunchMode.externalApplication,
          ),
          child: Text(t('Manage Google connections', 'Quản lý kết nối Google')),
        ),
      ],
    );
  }
}
