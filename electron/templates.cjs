// Mẫu mail mặc định cho từng bộ phận. Chỉ dùng lần đầu (hoặc khi bấm "Khôi phục mặc định");
// sau đó mẫu được lưu và sửa trong app (userData/settings.json).
//
// Biến chèn được trong tiêu đề/nội dung:
//   {{bo_phan}} {{ngay}} {{thu}} {{gio}} {{email}} {{cong_ty}} {{nguoi_gui}} {{dia_chi}} {{hotline}}

function body(position, prepare) {
  return `Chào bạn,

Cảm ơn bạn đã quan tâm và ứng tuyển vị trí ${position} tại {{cong_ty}}.

Sau khi xem xét hồ sơ, chúng tôi đánh giá cao kinh nghiệm của bạn và trân trọng mời bạn tham gia buổi phỏng vấn:

  • Vị trí: ${position}
  • Thời gian: {{gio}}, {{thu}} ngày {{ngay}}
  • Địa điểm: {{dia_chi}}

Để buổi trao đổi hiệu quả, bạn vui lòng chuẩn bị:
${prepare.map((p) => `  • ${p}`).join('\n')}

Bạn vui lòng phản hồi email này để xác nhận tham gia. Nếu khung giờ trên chưa phù hợp, hãy cho chúng tôi biết thời gian thuận tiện để sắp xếp lại.

Mọi thắc mắc xin liên hệ hotline {{hotline}}.

Trân trọng,
{{nguoi_gui}}
Bộ phận Tuyển dụng – {{cong_ty}}`;
}

const subject = (position) => `[{{cong_ty}}] Thư mời phỏng vấn vị trí ${position} – {{ngay}}`;

function make(id, name, prepare) {
  return { id, name, subject: subject(name), body: body(name, prepare) };
}

const DEFAULT_TEMPLATES = [
  make('marketing', 'Marketing', [
    'CV bản cứng và portfolio các chiến dịch đã triển khai (nếu có)',
    'Số liệu/kết quả nổi bật bạn từng đạt được (ROAS, CPA, tăng trưởng...)',
  ]),
  make('design', 'Design', [
    'CV và portfolio (link Behance/Drive hoặc file PDF)',
    'Laptop cá nhân nếu muốn trình bày trực tiếp sản phẩm',
  ]),
  make('customer-service', 'Customer Service', [
    'CV bản cứng',
    'Một vài tình huống chăm sóc khách hàng bạn từng xử lý',
  ]),
  make('seller-etsy', 'Seller Etsy', [
    'CV bản cứng',
    'Thông tin shop/listing Etsy bạn từng quản lý (nếu có)',
  ]),
  make('seller-amazon', 'Seller Amazon', [
    'CV bản cứng',
    'Kinh nghiệm vận hành Seller Central, PPC, listing (nếu có)',
  ]),
  make('it', 'IT', [
    'CV và link GitHub/dự án đã làm',
    'Laptop cá nhân (có thể có bài test kỹ thuật ngắn)',
  ]),
];

module.exports = { DEFAULT_TEMPLATES };
