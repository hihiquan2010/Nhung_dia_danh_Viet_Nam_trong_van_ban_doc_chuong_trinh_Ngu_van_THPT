# Nhung_dia_danh_Viet_Nam_trong_van_ban_doc_chuong_trinh_Ngu_van_THPT
Trang web giúp bạn đọc tìm hiểu các địa danh bằng bản đồ số
<br>
<strong> * Khuyến khích dùng các trình duyệt được cập nhật thường xuyên như Chrome,Cốc Cốc,... để có trải nghiệm tốt nhất </strong>
<img src="./HuongDan.png" alt="Hình ảnh Các Bước Sử Dụng" />
<strong> CẬP NHẬT <br/> QUÝ THẦY CÔ VÀ CÁC BẠN CÓ THỂ TRUY CẬP https://diadanhvanhoc.com/ để xem</strong>

<strong> Dưới đây là các tính năng do AI hỗ trợ: </strong>

## Phân chia dữ liệu và dịch vụ

| Thành phần | Nhà cung cấp | Dữ liệu / nhiệm vụ |
|---|---|---|
| Giao diện và mã nguồn | GitHub Pages | Phục vụ HTML, CSS, JavaScript tĩnh; không chứa Gemini key hay Supabase service-role key. |
| Tài khoản và nội dung | Supabase Auth + PostgreSQL | Hồ sơ và tên hiển thị; bài viết gồm tiêu đề, tác phẩm/địa danh, phân tích, đường dẫn ảnh; bình luận. |
| Ảnh và tệp | Supabase Storage | Bucket `community-media` lưu ảnh bài viết/avatar; database chỉ lưu đường dẫn. Giới hạn hiện đặt 5 MB/ảnh, chỉ JPEG/PNG/WebP. |
| Kiểm duyệt | Gemini API qua Supabase Edge Function | Kiểm duyệt tiêu đề, tác phẩm, phân tích, bình luận và tên hiển thị trước khi ghi database. Chỉ gửi văn bản cần kiểm duyệt tới Gemini, không gửi ảnh. |

Trang [Cộng đồng](./community.html) hiển thị 50 bài viết mới nhất cùng bình luận;
trang [Tài khoản](./account.html) quản lý hồ sơ, quyền truy cập, bài viết và bình
luận của thành viên.
Quyền ghi trực tiếp từ trình duyệt bị thu hồi; chỉ Edge Function mới ghi bài/bình luận
sau khi xác thực tài khoản và Gemini duyệt. Nếu AI lỗi, trả kết quả không hợp lệ
hoặc hết quota, nội dung bị từ chối và không lưu (fail closed). Server giới hạn tối
đa 10 lượt kiểm duyệt/phút toàn hệ thống và 3 lượt/phút/tài khoản để giảm nguy cơ
cạn quota.

Tài khoản và bản tin là hai trang riêng, có liên kết trên header. Nếu người dùng
chưa đăng nhập, thao tác tim/bình luận sẽ chuyển tới trang tài khoản rồi quay lại bài
đang xem sau khi đăng nhập. Biểu mẫu đăng bài chỉ mở khi người dùng chọn “Viết bài”.
Chủ bài có thể xóa bài của mình, kể cả khi bài
đang chờ duyệt; quyền sở hữu được xác nhận ở Edge Function và PostgreSQL. Bài đăng
hỗ trợ hashtag địa danh, tỉ lệ ảnh, gắn thẻ thành viên (thông báo chỉ phát sau khi
bài được duyệt), bộ đếm tim/bình luận/chia sẻ, lọc bài theo hashtag và gợi ý bài
được ghim hoặc có tương tác cao. Mục khám phá địa danh gợi ý các địa điểm liên
quan đến nội dung và tương tác, đồng thời cho phép tìm theo địa danh/tác phẩm.
Owner có thể ghim bài; vai trò tác giả hiển thị
cạnh tên trên từng bài.

### CAPTCHA và giới hạn đăng nhập

Trang Tài khoản và Cộng đồng dùng Cloudflare Turnstile trước khi gọi Supabase
Auth cho đăng nhập hoặc tạo tài khoản. Supabase phải bật xác minh CAPTCHA phía
máy chủ; widget phía trình duyệt một mình không ngăn được request giả mạo.

1. Tạo Turnstile widget cho `diadanhvanhoc.com` (và `www.diadanhvanhoc.com` nếu
   domain đó được dùng), rồi đặt **site key** thành GitHub Actions repository
   variable `TURNSTILE_SITE_KEY`.
2. Trong Supabase Dashboard, mở Authentication → Bot and Abuse Protection, bật
   CAPTCHA, chọn Cloudflare Turnstile và nhập **secret key**. Không đưa secret
   key vào repository, GitHub Pages hay biến công khai.
3. Supabase Auth giới hạn sign-in/sign-up theo IP. Mức mặc định hiện là 30 request
   mỗi 5 phút, có burst tối đa 30; xem Authentication → Rate Limits và điều chỉnh
   theo lưu lượng thực tế. Mạng trường học có thể dùng chung IP, nên giới hạn quá
   thấp sẽ chặn cả người dùng hợp lệ.

Workflow GitHub Pages dừng build nếu thiếu site key. Rate limit và CAPTCHA giảm
bot/brute-force vào Auth, nhưng không thay thế bảo vệ DDoS ở tầng mạng hoặc hạ
tầng của nhà cung cấp.

Header, tìm kiếm và footer được dùng chung từ `js/site_chrome.js` trên trang chủ,
cộng đồng, minigame và các trang địa danh.
Minigame production dùng đường dẫn `/minigame`, lấy câu hỏi từ danh mục trong
`js/data.js` (không lấy bài cộng đồng), có năm kiểu thử thách và bảng xếp hạng
theo điểm tốt nhất của tài khoản đã đăng nhập. Chế độ Vượt ải là runner liên tục:
nhảy qua bụi tre, cúi né chim bay và ghi điểm theo quãng đường. Cứ vượt năm
chướng ngại vật, trò chơi chuyển sang cảnh địa hình ngẫu nhiên gắn với một địa
danh trong danh mục và hiện tên địa danh đó. Các chế độ khác chơi tiếp không
giới hạn cho tới khi người chơi trượt lượt.
Đá bóng, bóng bàn, ném rổ và xếp gỗ dùng cảnh 3D WebGL dựng bằng hình khối tự
tạo; không sử dụng hình ảnh, nhân vật hay nhãn hiệu của trò chơi khác.

Người đăng nhập có thể xuất hiện trong sảnh online và ghép trận cùng chế độ với
một người chơi khác. Hai máy nhận cùng bộ câu hỏi và thứ tự thử thách; chơi đơn
vẫn mở cho khách. Trận kết thúc theo luật hiện tại của từng trò (trả lời sai/hết
giờ hoặc va chướng ngại vật); kết quả trận chỉ dùng để so điểm giữa hai người,
không được xem là điểm đã xác thực phía máy chủ và không đi vào bảng xếp hạng.
Migration
[`20261124010000_minigame_live_matches.sql`](./supabase/migrations/20261124010000_minigame_live_matches.sql)
phải được áp dụng riêng lên Supabase production trước khi bật ghép trận. Workflow
GitHub Pages chỉ triển khai website, không áp dụng migration; Supabase Realtime
cần cho phép private channels và tắt quyền truy cập public channel.

### Studio sáng tạo và cửa hàng

Người chơi đăng nhập bằng email đã xác minh nhận 10 điểm cho một chế độ minigame
đã hoàn tất (tối đa 3 chế độ/ngày, mỗi chế độ chỉ tính một lần/ngày). Người chơi
có thể đổi điểm theo tỷ lệ 100 điểm = 1 xu, rồi dùng xu để đổi 5 skin hồ sơ và
nhân vật. Mỗi tài khoản có ba nhân vật mặc định miễn phí. Điểm và xu không thể
chuyển, tặng, mua bán hoặc đổi thành tiền/vật phẩm đời thực. Skin hiện ở avatar
cộng đồng và nhân vật trong chế độ Vượt ải; nhân vật được chọn xuất hiện trong
avatar cộng đồng và đường chạy.

Studio là trang riêng tại [Tạo game](./studio.html), chỉ dùng để tạo và quản lý
game, độc lập với mục [Trò chơi](./html/game.html). Người dùng có thể lưu bản nháp hoặc xuất bản
đường chạy từ 3–12 vật phẩm trong danh sách cho phép và một trong năm bối cảnh
dựng sẵn. Game không nhận mã, CSS hay ảnh người chơi tải lên. Người chơi khác
cần email đã xác minh; một người chỉ được tính một lần cho mỗi game. Tác giả
nhận 25 điểm cho mỗi 10 người chơi duy nhất, không tính chính tác giả, tối đa
250 điểm mỗi tuần.

Ví điểm, đổi xu, skin và nhân vật nằm riêng tại [Cửa hàng](./store.html) trên
menu header; các chức năng này không còn nằm trong Studio.

Áp dụng migration
[`20261213220000_studio_points_and_creator_games.sql`](./supabase/migrations/20261213220000_studio_points_and_creator_games.sql)
và tiếp theo
[`20261214215002_studio_character_selection.sql`](./supabase/migrations/20261214215002_studio_character_selection.sql)
và
[`20261214230000_studio_currency_exchange.sql`](./supabase/migrations/20261214230000_studio_currency_exchange.sql)
trên Supabase trước khi dùng đầy đủ cửa hàng xu. Giá cửa hàng được quy đổi theo
tỷ lệ 100 điểm = 1 xu. GitHub Pages không thực thi migration. RPC giới hạn thời
gian và số lượt, nhưng tương tác minigame diễn ra trên trình duyệt nên không thể
xem điểm game là bằng chứng chống bot tuyệt đối.

### Vai trò cộng đồng

Mọi tài khoản mới mặc định có role `users`; chỉ Owner được cấp Moderator cho tài
khoản đã xác nhận email. Moderator có thể kiểm duyệt bài và đề xuất cấm tài khoản
users; đề xuất cần một Moderator khác duyệt. Owner có thể cấm trực tiếp và đăng
thông báo trên trang chủ. Role, lệnh cấm và nhật ký bảo mật được kiểm tra phía
Supabase/Edge Function; không trao quyền chỉnh sửa repository hay GitHub Pages.

Sau khi migration vai trò đã được áp dụng lên đúng project, đăng nhập Supabase CLI
bằng tài khoản quản trị project rồi chạy
`bash scripts/setup-owner.sh <supabase-project-ref>` để cấp Owner đầu tiên cho
một tài khoản đã đăng ký và xác nhận email. Script hỏi email trực tiếp trong
terminal và không ghi email vào mã nguồn. Chỉ một Owner ban đầu được tạo; các
Moderator được quản lý sau đó trong trang Tài khoản.

### Chạy cộng đồng trên máy này

Yêu cầu: Docker Desktop đang chạy, Node.js, Supabase CLI và Git Bash. Tạo Gemini API
key trong [Google AI Studio](https://aistudio.google.com/apikey); **không gửi key
qua chat, không đặt key vào JavaScript**.

1. Mở Git Bash trong thư mục dự án, chạy `bash scripts/setup-gemini-local.sh` và
   nhập key tại prompt ẩn. Script chỉ lưu vào `supabase/.env.local`, file đã được
   bỏ qua bởi Git.
2. Chạy `bash scripts/run-community-local.sh`. Script khởi động Supabase local,
   áp dụng migration vào database **local**, tạo cấu hình trình duyệt dùng API/key
   local cùng Turnstile test site key và chạy Edge Function. Nó không kết nối
   project Supabase từ xa.
3. Mở Git Bash thứ hai cùng thư mục, chạy `python -m http.server 8765`, rồi vào
   `http://127.0.0.1:8765/community.html`. Email đăng ký thử nghiệm được xem trong
   Supabase Mailpit local tại `http://127.0.0.1:54324`; Studio local ở
   `http://127.0.0.1:54323`.
4. Nhấn Ctrl+C ở cửa sổ chạy Edge Function để dừng. Không chạy `supabase db reset`
   nếu chưa muốn xóa dữ liệu trong database local.

`bash scripts/setup-local.sh` vẫn có thể dùng để nhập URL/key publishable của một
project Supabase vào cấu hình trình duyệt, nhưng thao tác đó không chạy migration
hoặc triển khai Edge Function.

### Gói miễn phí và quota

Dung lượng Storage, băng thông, giới hạn database và quota Gemini phụ thuộc gói,
model, khu vực và trạng thái project. Con số như 500 MB database, 1 GB Storage hay
15 request/phút không phải cam kết cố định của ứng dụng. Hãy xem mức quota đang áp
dụng trong Supabase dashboard và [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits);
Google lưu ý giới hạn thay đổi theo model/project và không được đảm bảo. Gemini
free-tier cũng chịu điều khoản xử lý dữ liệu của nhà cung cấp; cân nhắc điều này
trước khi gửi nội dung cá nhân/nhạy cảm để kiểm duyệt.

### Triển khai Supabase và GitHub Pages

`.github/workflows/deploy.yml` triển khai GitHub Pages khi có push lên nhánh `main`.
Trước đó cần cấu hình repository variable `TURNSTILE_SITE_KEY` và bật CAPTCHA
phía Supabase Auth như mục trên.
Trước khi deploy, chạy `bash scripts/setup-gemini-local.sh` để nhập Gemini key tại
prompt ẩn; key sẽ ở trong file local bị Git bỏ qua. Sau khi xác định đúng project
ref Supabase, chạy
`bash scripts/deploy.sh --confirm-deploy <supabase-project-ref>`. Script chạy các
migration trên project đó, lưu Gemini key làm Edge Function secret, deploy
`community-api`, cập nhật GitHub secrets, tạo commit và push lên nhánh mặc định.
Không dán Gemini key vào lệnh, chat hoặc mã nguồn.

Chỉ dùng anon/publishable key ở trình duyệt; tuyệt đối không đặt `service_role` key
hoặc Gemini key trong GitHub Pages. Workflow tạo cấu hình client từ GitHub secrets
trong lúc deploy. Nếu bật xác nhận email trên Supabase từ xa, người dùng cần xác
nhận email trước khi đăng nhập.
