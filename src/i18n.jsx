import React from "react";
import { getStored, setStored } from "./storage.js";
import { bookingText } from "./booking-messages.js";
import { guidePrice, packageExclusions, rienCatalog, standbyFees } from "../shared/catalog.js";

const requestedLanguage = new URLSearchParams(location.search).get("lang");
const preferred = requestedLanguage || getStored("localStorage", "rien-language", "id");
const language = preferred === "en" ? "en" : "id";
export const clientLanguageQuery = requestedLanguage ? `?lang=${language}` : "";
let interfaceLanguage = language;
export let clientLocale = language === "id" ? "id-ID" : "en-GB";
export function setInterfaceLanguage(studio) {
  interfaceLanguage = studio ? "en" : language;
  clientLocale = interfaceLanguage === "id" ? "id-ID" : "en-GB";
  document.documentElement.lang = interfaceLanguage;
}
export const bookingMessage = (key, values) => bookingText(interfaceLanguage, key, values);
export const clientBookingMessage = (key) => bookingText(language, key);
const id = {
  "We recommend using a hydrating sheet mask before your appointment.":
    "Disarankan menghidrasi kulit dengan sheet mask sebelum appointment.",
  "Have any laser or injection treatments at least one month before your appointment.":
    "Treatment laser / injection maksimal dilakukan H-1 bulan sebelum appointment.",
  "Stop using creams prescribed by your doctor at least seven days before your appointment.":
    "Hentikan penggunaan krim dokter maksimal H-7 sebelum appointment.",
  "Avoid skincare with active ingredients for at least three days before your appointment.":
    "Hindari penggunaan skincare dengan bahan aktif maksimal H-3 sebelum appointment.",
  "Consider eyebrow threading for a cleaner, more defined makeup look.":
    "Threading alis disarankan bagi yang menginginkan hasil makeup yang lebih maksimal dan rapi.",
  "If you’re getting your hair styled, we recommend washing it no later than the day before.":
    "Keramas disarankan maksimal H-1 untuk hairdo.",
  "Prepare and iron your hijab and inner cap in advance.":
    "Siapkan dan setrika hijab serta ciput terlebih dahulu.",
  "Wash your face with a facial cleanser.": "Cuci wajah dengan sabun muka.",
  "Make sure your hair is dry.": "Pastikan rambut sudah kering.",
  "Make sure your hijab and inner cap are ironed.": "Pastikan hijab dan ciput sudah disetrika.",
  "We recommend wearing a button-front or loose top.":
    "Disarankan menggunakan atasan berkancing atau atasan yang longgar.",
  "Retouch is available for the time included in your package.":
    "Retouch dilakukan sesuai dengan durasi yang termasuk dalam package.",
  "Extra time or standby beyond the time included in your package costs extra.":
    "Tambahan waktu / standby di luar durasi package akan dikenakan biaya tambahan.",
  "The looks": "Hasil riasan",
  "Discover the looks": "Lihat hasil riasan",
  "SELECTED WORK / BY RIEN": "PILIHAN KARYA / OLEH RIEN",
  "Different looks.": "Beragam riasan.",
  "Always you.": "Tetap diri Anda.",
  "A closer look at Rien’s artistry, from soft definition to the final touch.":
    "Lihat karya Rien lebih dekat, dari riasan lembut hingga sentuhan akhir.",
  "Eight portraits. Every detail, considered.": "Delapan potret. Setiap detail, sepenuh hati.",
  "Bridal makeup with a lace veil, jasmine flowers and a white beaded kebaya": "Riasan pengantin dengan kerudung renda, bunga melati dan kebaya putih berpayet",
  "Previous portrait": "Potret sebelumnya",
  "Next portrait": "Potret berikutnya",
  "Rien’s makeup portfolio": "Portofolio riasan Rien",
  "Swipe or use the arrows to explore": "Geser atau gunakan panah untuk melihat",
  "Soft definition": "Lembut dan tegas",
  "A luminous finish": "Hasil bercahaya",
  "Softly sculpted": "Dimensi yang lembut",
  "Quiet confidence": "Percaya diri dalam ketenangan",
  "Light in the details": "Kilau dalam detail",
  "Warm radiance": "Pesona yang hangat",
  "The final touch": "Sentuhan akhir",
  "Defined eyes and rose lips, with a black satin outfit": "Riasan mata tegas dan bibir mawar, dengan busana satin hitam",
  "Luminous makeup with an ivory hijab and beaded outfit": "Riasan bercahaya dengan hijab gading dan busana berpayet",
  "Softly sculpted makeup, glossy nude lips and a gold outfit": "Riasan berdimensi lembut, bibir nude mengilap dan busana emas",
  "Rose-toned makeup, a pearl hairpiece and black satin": "Riasan bernuansa mawar, hiasan rambut mutiara dan satin hitam",
  "Shimmering eye makeup and rose lips with an ivory hijab": "Riasan mata berkilau dan bibir mawar dengan hijab gading",
  "Warm radiant makeup with a gold beaded outfit": "Riasan hangat bercahaya dengan busana emas berpayet",
  "A brush applying the finishing touches to luminous makeup": "Kuas memberikan sentuhan akhir pada riasan bercahaya",
  "Skip to main content": "Langsung ke konten utama",
  "One artist. Two hours per person, back to back.":
    "Satu MUA. Dua jam per orang, dikerjakan berurutan.",
  "The total shown covers everyone in the same package. Transport is quoted separately.":
    "Total mencakup semua orang dengan paket yang sama. Transport dihitung terpisah.",
  "Contact Rien to agree on the exact headcount, package and schedule.":
    "Hubungi Rien untuk menyepakati jumlah orang, paket dan jadwal.",
  "2 people (4 hours)": "2 orang (4 jam)",
  "3 people (6 hours)": "3 orang (6 jam)",
  "4 people (8 hours)": "4 orang (8 jam)",
  person: "orang",
  people: "orang",
  Pricelists: "Pricelist",
  From: "Mulai",
  "Choose your package": "Pilih paket Anda",
  "Rien’s pricelists.": "Pricelist Rien.",
  "Read pricelist": "Baca pricelist",
  "Download PDF": "Unduh PDF",
  "Back to pricelists": "Kembali ke pricelist",
  "Opening pricelist…": "Membuka pricelist…",
  "Pricelist not found": "Pricelist tidak ditemukan",
  "Read Rien’s packages, preparation guide and booking terms here, or download the original PDFs.":
    "Baca paket, panduan persiapan dan ketentuan booking Rien di sini, atau unduh PDF aslinya.",
  "Makeup location / address": "Lokasi / alamat makeup",
  "Makeup location (address or Google Maps link required)":
    "Lokasi makeup (wajib isi alamat atau tautan Google Maps)",
  "Makeup location (optional)": "Lokasi makeup (opsional)",
  "Studio, venue or home address": "Studio, lokasi acara atau alamat rumah",
  "Home service mainly covers South and Central Jakarta. Ask Rien about other areas.":
    "Layanan ke lokasi terutama mencakup Jakarta Selatan dan Jakarta Pusat. Untuk area lain, tanyakan ke Rien.",
  "Enter the makeup address (or write “Studio”) or paste a Google Maps link. Rien quotes transport separately.":
    "Masukkan alamat makeup (atau tulis “Studio”) atau tempel tautan Google Maps. Biaya transport ditentukan terpisah oleh Rien.",
  "Google Maps link": "Tautan Google Maps",
  "Landmark / patokan (optional)": "Patokan (opsional)",
  "Enter a makeup address or a Google Maps link.":
    "Masukkan alamat makeup atau tautan Google Maps.",
  "Please enter a valid Google Maps link.":
    "Masukkan tautan Google Maps yang valid.",
  "Please enter a valid makeup address.": "Masukkan alamat makeup yang valid.",
  "Please enter a valid patokan.": "Masukkan patokan yang valid.",
  "Please enter a valid phone number.": "Masukkan nomor telepon atau WhatsApp yang valid.",
  "Please enter a valid email address.": "Masukkan alamat email yang valid.",
  "The service price changed. Please review the current price and request again.":
    "Harga layanan telah diperbarui. Silakan tinjau harga terbaru dan ajukan kembali.",
  "Too many attempts. Please try again in a minute.":
    "Terlalu banyak percobaan. Silakan coba lagi dalam satu menit.",
  "Too many attempts. Please try again in 15 minutes.":
    "Terlalu banyak percobaan. Silakan coba lagi dalam 15 menit.",
  "Client name": "Nama klien",
  "Times shown in": "Waktu dalam",
  "· 1 person": "· 1 orang",
  "Event date": "Tanggal acara",
  "A little time for yourself. A look you’ll love.":
    "Waktu untuk diri sendiri. Riasan yang Anda sukai.",
  "Our services": "Layanan kami",
  "The experience": "Cara pemesanan",
  "Toggle navigation": "Buka menu",
  Home: "Beranda",
  "A LITTLE GLOW, A LOT OF YOU": "SEDIKIT GLOW, TETAP DIRI ANDA",
  "Your moment,": "Momen Anda,",
  "Your moment, beautifully made.": "Riasan sepenuh hati untuk momen Anda.",
  "Makeup by Rien for brides, graduations and special occasions, in the studio or at your location in South & Central Jakarta.":
    "Makeup oleh Rien untuk pengantin, wisuda, dan acara spesial, di studio atau ke lokasi Anda di Jakarta Selatan & Pusat.",
  "Makeup artist in South & Central Jakarta": "MUA Jakarta Selatan & Pusat untuk Pengantin & Wisuda",
  "Packages & prices": "Paket & harga",
  "Makeup services": "Layanan makeup",
  "Engagement & family": "Lamaran dan keluarga",
  "How to book": "Cara memesan",
  "By appointment · Studio & on-location": "Dengan janji temu · Di studio atau ke lokasi Anda",
  "Makeup Only": "Makeup saja",
  "With Retouch (max 3 hours)": "Dengan retouch (maks. 3 jam)",
  "Makeup Only with Retouch (max 3 hours)": "Makeup saja + retouch (maks. 3 jam)",
  "Makeup + Hairdo / Hijabdo": "Makeup + hairdo / hijabdo",
  "Makeup + Hairdo / Hijabdo with Retouch (max 3 hours)": "Makeup + hairdo / hijabdo + retouch (maks. 3 jam)",
  "Makeup with Hairdo/Hijabdo": "Makeup + hairdo / hijabdo",
  "Makeup with Hairdo/Hijabdo with Retouch (max 3 hours)": "Makeup + hairdo / hijabdo + retouch (maks. 3 jam)",
  "Hairdo with stylist": "Hairdo oleh penata profesional",
  "Hijabdo with stylist": "Hijabdo oleh penata profesional",
  "Trial Wedding Makeup": "Trial makeup pengantin",
  "Trial wedding makeup": "Trial makeup pengantin",
  "Standby fee": "Biaya standby",
  "Overtime or standby fee": "Biaya overtime atau standby",
  beautifully: "dirias",
  "made.": "sepenuh hati.",
  "Makeup that celebrates you. From life’s biggest days to just-because moments, find your look and leave the rest to us.":
    "Riasan yang merayakan diri Anda. Untuk hari istimewa maupun momen sederhana, pilih tampilan Anda dan percayakan sisanya pada kami.",
  "Thoughtful artistry.": "Sentuhan penuh perhatian.",
  "Effortless confidence.": "Percaya diri tanpa ribet.",
  "THE ART OF FEELING LIKE YOU": "SENI MENJADI DIRI SENDIRI",
  "A beautiful look.": "Tampilan menawan.",
  "An even better feeling.": "Perasaan lebih istimewa.",
  "YOUR BEAUTY, NEVER A FORMULA": "KECANTIKAN ANDA, BUKAN RUMUS",
  "Personalized to you": "Sesuai karakter Anda",
  "Premium products": "Produk premium",
  "Made for your moment": "Untuk momen Anda",
  "THE SERVICE MENU": "PILIHAN LAYANAN",
  "A look for": "Riasan untuk",
  "every occasion.": "setiap acara.",
  "Find your perfect fit. Choose a service,":
    "Temukan yang sesuai. Pilih layanan,",
  "pick a time, and we’ll take it from there.":
    "pilih waktu, dan kami bantu selanjutnya.",
  "Prices in": "Harga dalam",
  "LESS PLANNING. MORE LOOKING FORWARD.": "LEBIH SEDERHANA. LEBIH DINANTIKAN.",
  "Your next glow,": "Pesona Anda berikutnya,",
  "in three little steps.": "dalam tiga langkah.",
  "We believe booking your makeup should feel as good as the finished look.":
    "Memesan riasan seharusnya senyaman hasil riasannya.",
  "Find your look": "Pilih tampilan Anda",
  "Explore the menu and choose the service that feels right for your occasion.":
    "Lihat menu dan pilih layanan yang sesuai dengan acara Anda.",
  "Compare per-person prices and pick the package for your occasion.":
    "Bandingkan harga per orang dan pilih paket sesuai acara Anda.",
  "Pick a date and time": "Pilih tanggal & jam",
  "See open times, add your details and send a request. No payment is taken at this step.":
    "Lihat jam yang masih tersedia, isi data Anda, lalu kirim pengajuan. Belum ada pembayaran di tahap ini.",
  "Pay to confirm": "Bayar DP untuk konfirmasi",
  "Rien checks availability, then sends the final price and a transport quote for your location. Your date is confirmed once she receives the 50% deposit, or full payment for bookings less than seven days ahead.":
    "Rien mengecek jadwal, lalu mengirim harga akhir dan biaya transport sesuai lokasi. Jadwal terkonfirmasi setelah Rien menerima DP 50%, atau pelunasan untuk pemesanan kurang dari tujuh hari sebelum acara.",
  "Have something special in mind?": "Punya rencana istimewa?",
  "LET’S MAKE IT YOURS": "WUJUDKAN TAMPILAN ANDA",
  "Say hello on WhatsApp": "Sapa melalui WhatsApp",
  "Bridal, group bookings, or a little question, we’re here to help you find your perfect fit.":
    "Untuk pengantin, grup, atau pertanyaan lain, kami siap membantu Anda.",
  "Sample services and prices. Customize these in Studio settings before sharing with clients.":
    "Contoh layanan dan harga. Perbarui melalui Pengaturan Studio sebelum dibagikan kepada klien.",
  BRIDAL: "PENGANTIN",
  OCCASION: "ACARA",
  EVERYDAY: "HARIAN",
  "Awaiting confirmation": "Menunggu konfirmasi",
  Confirmed: "Dikonfirmasi",
  Completed: "Selesai",
  Cancelled: "Dibatalkan",
  Paid: "Lunas",
  "Part paid": "Dibayar sebagian",
  Unpaid: "Belum dibayar",
  "Thoughtful, long-wearing bridal artistry for your most meaningful day. Includes a consultation and premium lashes.":
    "Riasan pengantin tahan lama untuk hari paling berarti. Termasuk konsultasi dan bulu mata premium.",
  "Questions before you book?": "Ada pertanyaan sebelum memesan?",
  "Ask Rien about packages, group bookings or areas outside South & Central Jakarta.":
    "Tanyakan langsung ke Rien soal paket, pemesanan grup, atau area di luar Jakarta Selatan & Pusat.",
  "Chat with Rien on WhatsApp": "Chat Rien di WhatsApp",
  "Made with care. Worn with confidence.":
    "Dirias sepenuh hati. Tampil percaya diri.",
  "Keep this private status link to check your booking, request a different time, or request a cancellation.":
    "Simpan tautan pribadi ini untuk mengecek jadwal, mengajukan perubahan waktu, atau mengajukan pembatalan.",
  "Making room for a beautiful moment…": "Menyiapkan momen indah Anda…",
  "We couldn’t load the studio.": "Studio belum dapat dimuat.",
  "Try again": "Coba lagi",
  "Loading your private booking status…": "Memuat status pengajuan pribadi…",
  pending: "Menunggu konfirmasi",
  confirmed: "Dikonfirmasi",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  paid: "Lunas",
  "part paid": "Dibayar sebagian",
  unpaid: "Belum dibayar",
  "Appointment:": "Jadwal:",
  Issued: "Diterbitkan",
  Due: "Jatuh tempo",
  "Reference:": "Referensi:",
  "Thank you for choosing": "Terima kasih telah memilih",
  "Select the payment details above to copy":
    "Pilih detail pembayaran di atas untuk menyalin",
  "After transferring, send your receipt with invoice":
    "Setelah transfer, kirim bukti pembayaran beserta nomor tagihan",
  "to the studio. Payments are checked and recorded manually; the balance updates after the studio records your payment.":
    "ke studio. Pembayaran diperiksa dan dicatat secara manual; sisa tagihan berubah setelah studio mencatat pembayaran Anda.",
  "All services": "Semua layanan",
  Services: "Layanan",
  "How it works": "Cara pesan",
  "Studio login": "Masuk studio",
    "Explore services": "Lihat layanan",
  "Current prices and dates are unavailable. You can still browse Rien’s looks and original pricelists.":
    "Harga dan jadwal terbaru belum tersedia. Anda tetap bisa melihat hasil riasan dan pricelist asli Rien.",
  "Loading current prices and dates…": "Memuat harga dan jadwal terbaru…",
  "Original pricelists": "Pricelist asli",
  "Change date or package": "Ubah jadwal atau paket",
  "{count} people": "{count} orang",
  "Find your service": "Pilih layanan",
  "Check dates": "Cek jadwal",
  "Your beauty menu.": "Pilihan riasan Anda.",
  "Find your look.": "Temukan riasan Anda.",
  Occasion: "Acara",
  Bridal: "Pengantin",
  Everyday: "Harian",
  "Signature soft glam": "Riasan soft glam",
  "The bridal experience": "Riasan pengantin",
  "Graduation glow": "Riasan wisuda",
  "Everyday elegance": "Riasan natural harian",
  "A luminous complexion, softly defined eyes, and a look that feels like you. For celebrations, dinners, and everything in between.":
    "Riasan kulit bercahaya dan mata lembut untuk pesta, makan malam, dan momen istimewa.",
  "Your moment deserves something extraordinary. A personalized bridal look with premium lashes, skin preparation, and a consultation to bring your vision to life.":
    "Riasan pengantin personal dengan bulu mata premium, persiapan kulit, dan konsultasi untuk mewujudkan tampilan Anda.",
  "Camera-ready, fresh-faced makeup to celebrate your next chapter. Includes lashes and a finishing touch-up kit.":
    "Riasan segar siap kamera untuk wisuda. Termasuk bulu mata dan perlengkapan touch-up.",
  "A polished, natural finish that enhances your features. Lightweight skin, a little definition, and effortless confidence.":
    "Riasan natural ringan yang menonjolkan kecantikan Anda untuk tampil percaya diri.",
  "Choose a date and time.": "Pilih tanggal & jam.",
  "Add your details.": "Lengkapi data Anda.",
  "Choose your date": "Pilih tanggal",
  "Earlier dates": "Tanggal sebelumnya",
  "Later dates": "Tanggal berikutnya",
  Open: "Buka",
  "No slots": "Penuh",
  "Or choose another date": "Atau pilih tanggal lain",
  "Available times": "Jam tersedia",
  "Checking availability…": "Memeriksa jadwal…",
  "No times available on this date. Try another day.":
    "Tidak ada jam tersedia. Silakan pilih tanggal lain.",
  "This date has passed.": "Tanggal ini sudah lewat.",
  "Bookings open up to 90 days ahead.":
    "Pemesanan dibuka sampai 90 hari ke depan.",
  "The studio is closed on this weekday.": "Studio tutup pada hari ini.",
  "The studio is unavailable on this date.":
    "Studio tidak tersedia pada tanggal ini.",
  "No appointment fits the remaining studio hours today.":
    "Sisa jam kerja hari ini tidak cukup. Silakan pilih hari lain.",
  "No times remain for this service. Try a nearby date.":
    "Tidak ada jam tersisa untuk layanan ini. Coba tanggal terdekat.",
  "Continue to your details": "Lanjutkan ke data diri",
  "Your name": "Nama Anda",
  "WhatsApp / phone": "WhatsApp / telepon",
  "Email (optional)": "Email (opsional)",
  "Anything you’d like us to know? (optional)":
    "Catatan acara, alamat, atau kebutuhan lain (opsional)",
  "Your occasion or preferred look…": "Acara atau tampilan yang diinginkan…",
  "Request appointment": "Ajukan jadwal",
  "Send booking request": "Kirim pengajuan jadwal",
  "Sending your request…": "Mengirim pengajuan…",
  Change: "Ubah",
  "Request received, not confirmed yet.":
    "Pengajuan diterima, belum dikonfirmasi.",
  "No payment has been taken. Unconfirmed requests expire after 24 hours. Your notes are saved in the studio; they are not included in the WhatsApp draft for privacy. If you have not heard back, contact the studio before requesting again.":
    "Belum ada pembayaran. Pengajuan tanpa konfirmasi kedaluwarsa setelah 24 jam. Catatan Anda tersimpan di studio, tetapi tidak dimasukkan ke draf WhatsApp demi privasi. Hubungi studio jika belum mendapat kabar sebelum mengajukan ulang.",
  "Send the details on WhatsApp (optional)": "Kirim detail via WhatsApp (opsional)",
  "Back to services": "Kembali ke layanan",
  "Save / view booking status": "Simpan / lihat status pengajuan",
  "How many people?": "Untuk berapa orang?",
  "1 person": "1 orang",
  "5+ people (group inquiry)": "5+ orang (tanya grup)",
  "Everyone ready by": "Semua harus siap pukul",
  "Group quote required. No slot will be booked.":
    "Grup perlu penawaran khusus. Jadwal belum dipesan.",
  "Listed prices and durations are per person. Multiple artists, travel, discounts and your ready-by deadline must be confirmed by the studio.":
    "Harga dan durasi berlaku per orang. Jumlah perias, perjalanan, diskon, dan batas waktu selesai harus dikonfirmasi studio.",
  "Ask for a group quote": "Minta penawaran grup",
  "Contact the studio directly for a group quote before requesting.":
    "Hubungi studio untuk penawaran grup sebelum mengajukan.",
  "By sending this request, you agree to be contacted by the studio about your booking. No payment is taken here.":
    "Dengan mengirim pengajuan, Anda setuju dihubungi studio mengenai pemesanan ini. Tidak ada pembayaran di halaman ini.",
  "Your invoice, all in one place.": "Rincian tagihan Anda.",
  "Print / save as PDF": "Cetak / simpan PDF",
  "Book again / browse services": "Pesan lagi / lihat layanan",
  "Billed to": "Ditagihkan kepada",
  Invoice: "Tagihan",
  Description: "Keterangan",
  Amount: "Jumlah",
  Total: "Total",
  "Payment received": "Pembayaran diterima",
  "Balance due": "Sisa tagihan",
  "This booking is cancelled or expired. Please do not make a payment for this invoice.":
    "Pemesanan ini dibatalkan atau kedaluwarsa. Jangan lakukan pembayaran untuk tagihan ini.",
  "Payment details": "Detail pembayaran",
  "Payment history": "Riwayat pembayaran",
  "Copy payment details": "Salin detail pembayaran",
  "Payment details copied": "Detail pembayaran disalin",
  "Contact studio about payment": "Hubungi studio soal pembayaran",
  "Invoice not found.": "Tagihan tidak ditemukan.",
  "Invoice link not found.": "Tautan tagihan tidak ditemukan.",
  "Booking link not found.": "Tautan pengajuan tidak ditemukan.",
  "We couldn’t load your booking.": "Pengajuan Anda belum dapat dimuat.",
  "Something went wrong. Please try again.": "Terjadi kesalahan. Silakan coba lagi.",
  "Choose a valid date.": "Pilih tanggal yang valid.",
  "That time is no longer available. Please choose another time.": "Jam tersebut sudah tidak tersedia. Silakan pilih jam lain.",
  "Opening your invoice…": "Membuka tagihan…",
  "Your recent requests on this device": "Pengajuan terakhir di perangkat ini",
  "Keep your private status link to check your booking or request a change.":
    "Simpan tautan pribadi untuk mengecek jadwal atau mengajukan perubahan.",
  "No requests saved on this device yet. Choose a service above to request a date.":
    "Belum ada pengajuan yang tersimpan di perangkat ini. Pilih layanan di atas untuk mengajukan jadwal.",
  "No requests saved on this device yet. Submit an appointment request and your private status link will appear here.":
    "Belum ada pengajuan di perangkat ini. Kirim pengajuan jadwal dan tautan status pribadi Anda akan muncul di sini.",
  "Your booking request": "Pengajuan jadwal Anda",
  "Your booking": "Jadwal Anda",
  "Your appointment is confirmed by the studio.":
    "Jadwal Anda sudah dikonfirmasi studio.",
  "Appointment completed.": "Layanan selesai.",
  "This request is cancelled or expired. Contact the studio before submitting a new request.":
    "Pengajuan dibatalkan atau kedaluwarsa. Hubungi studio sebelum mengajukan ulang.",
  "To correct other details, contact the studio using this reference. Keep this link private.":
    "Untuk mengoreksi detail lain, hubungi studio dengan nomor referensi ini. Jaga kerahasiaan tautan.",
  "Change your booking": "Ubah jadwal Anda",
  "Request a reschedule": "Ajukan perubahan jadwal",
  "Request a cancellation": "Ajukan pembatalan",
  "Reschedule request": "Pengajuan perubahan jadwal",
  "Cancellation request": "Pengajuan pembatalan",
  "Proposed date": "Tanggal yang diajukan",
  "Proposed time": "Jam yang diajukan",
  "Choose a time": "Pilih jam",
  "Note (optional)": "Catatan (opsional)",
  "Reason (optional)": "Alasan (opsional)",
  "Send change request": "Kirim pengajuan perubahan",
  "Sending…": "Mengirim…",
  "Changes take effect only after the studio approves your request.":
    "Perubahan berlaku hanya setelah pengajuan Anda disetujui studio.",
  "Your change request is awaiting studio review. Your booking has not changed.":
    "Pengajuan perubahan Anda menunggu tinjauan studio. Jadwal Anda belum berubah.",
  "The studio approved your change request.": "Studio menyetujui pengajuan perubahan Anda.",
  "The studio declined your change request. Your booking has not changed.":
    "Studio menolak pengajuan perubahan Anda. Jadwal Anda tidak berubah.",
  "This change request was closed because the booking is no longer active.":
    "Pengajuan perubahan ini ditutup karena jadwal sudah tidak aktif.",
  "This booking is no longer eligible for changes.": "Jadwal ini sudah tidak bisa diubah.",
  "A change request is already awaiting studio review.": "Sudah ada pengajuan perubahan yang menunggu tinjauan studio.",
  "No other times are available on this date.": "Tidak ada jam lain yang tersedia pada tanggal ini.",
  "Contact studio": "Hubungi studio",
  "Close dialog": "Tutup dialog",
  "To save a copy, choose “Save as PDF” in your print options. On a phone, use your browser’s print or share menu. Turn off “Headers and footers” in print settings to omit the private invoice link from the PDF. Anyone with the link can view this invoice.":
    "Pilih “Simpan sebagai PDF” pada menu cetak atau berbagi browser. Matikan “Header dan footer” agar tautan pribadi tagihan tidak ikut dicetak. Siapa pun yang memiliki tautan dapat melihat tagihan ini.",
};
const catalogTranslations = [
  [
    "Bridal makeup. Accessories, attire, melati and soft lenses are not included.",
    "Makeup pengantin. Aksesori, busana, melati dan lensa kontak tidak termasuk.",
  ],
  [
    "For engagement, mother of the bride and sister of the bride.",
    "Untuk lamaran, ibu pengantin dan saudara perempuan pengantin.",
  ],
  [
    "The Graduate package from the graduation pricelist.",
    "Paket The Graduate untuk makeup wisuda.",
  ],
  [
    "The Companion package from the graduation pricelist.",
    "Paket The Companion untuk pendamping wisuda.",
  ],
  [
    "For bridesmaids, wedding guests, prom, parties, events, MC and concerts.",
    "Untuk bridesmaid, tamu pernikahan, prom, pesta, acara, MC dan konser.",
  ],
  [
    "For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding and photoshoots.",
    "Untuk wisuda, pengajian, siraman, aqiqah, mitoni, ulang tahun, hari jadi, prewedding dan pemotretan.",
  ],
];
for (const [en, idText] of catalogTranslations)
  for (const [duration, translatedDuration] of [
    ["Approx. two hours per person.", "Estimasi dua jam per orang."],
    [
      "Retouch up to three hours after makeup application.",
      "Retouch hingga tiga jam setelah pengaplikasian makeup.",
    ],
  ])
    id[`${en} ${duration} Transport is quoted separately.`] =
      `${idText} ${translatedDuration} Transport dihitung terpisah oleh Rien.`;
const guideCopy = {
  "Bridal makeup.": "Makeup pengantin.",
  "Accessories, attire, melati and soft lenses are not included.": "Aksesori, busana, melati dan lensa kontak tidak termasuk.",
  "Approx. two hours per person.": "Estimasi dua jam per orang.",
  "Retouch up to three hours after makeup application.": "Retouch hingga tiga jam setelah pengaplikasian makeup.",
  "Transport is quoted separately.": "Transport dihitung terpisah oleh Rien.",
  "Wedding day makeup for the bride.": "Makeup pengantin untuk hari pernikahan.",
  "For engagement, the mother of the bride or the sister of the bride.": "Untuk lamaran, ibu pengantin, atau saudara perempuan pengantin.",
  "For the graduating client.": "Untuk klien yang akan wisuda.",
  "For a companion attending graduation.": "Untuk pendamping wisuda.",
  "For bridesmaids, wedding guests, prom, parties, event guests, MCs and concerts.": "Untuk bridesmaid, tamu pernikahan, prom, pesta, tamu acara, MC, dan konser.",
  "For graduation, Quran recitation, siraman, aqiqah, mitoni, birthdays, anniversaries, prewedding, the mother or sister of the bride-to-be, and photoshoots.":
    "Untuk wisuda, pengajian, siraman, aqiqah, mitoni, ulang tahun, hari jadi, prewedding, ibu atau saudara perempuan calon pengantin, dan pemotretan.",
  "Makeup takes about two hours per person.": "Makeup memerlukan waktu sekitar dua jam per orang.",
  "Retouch is available for up to three hours after the initial makeup application is complete.": "Retouch tersedia hingga tiga jam setelah pengaplikasian makeup awal selesai.",
  "Hairdo and hijabdo are available separately with a professional stylist.": "Hairdo dan hijabdo tersedia terpisah dengan penata profesional.",
  "Hairdo or hijabdo is included and provided by a professional stylist.": "Paket ini termasuk hairdo atau hijabdo oleh penata profesional.",
  [packageExclusions.bridal]: "Aksesori, busana pengantin, melati, dan lensa kontak tidak termasuk.",
  [packageExclusions.standard]: "Aksesori, busana, melati, dan lensa kontak tidak termasuk.",
  "Prices are non-negotiable.": "Harga tidak dapat ditawar.",
  "Rien quotes transport separately based on location.": "Rien menentukan biaya transportasi secara terpisah sesuai lokasi.",
};
for (const fee of Object.values(standbyFees))
  guideCopy[`Overtime or standby costs ${guidePrice(fee)} per hour.`] =
    `Biaya overtime atau standby adalah ${guidePrice(fee)} per jam.`;
for (const exclusion of Object.values(packageExclusions))
  id[exclusion] = guideCopy[exclusion];
const translateGuideDescription = (description) => description
  .split(/((?<!\bApprox\.)(?<=[.!?])\s+|\r?\n)/)
  .map((sentence) => Object.hasOwn(guideCopy, sentence) ? guideCopy[sentence] : sentence)
  .join("");
for (const { description } of rienCatalog)
  id[description] = translateGuideDescription(description);
export function clientGuideDescription(description) {
  if (language !== "id") return description;
  return Object.hasOwn(id, description.trim().replace(/\s+/g, " "))
    ? t(description, language)
    : translateGuideDescription(description);
}
const draftTranslations = [
  ["Check dates for {service}", "Cek jadwal {service}"],
  ["MAKEUP WITH RIEN · YOUR STUDIO", "MAKEUP WITH RIEN · STUDIO ANDA"],
  [
    "Hi {client}, about your {service} appointment on {date} at {time} {zone} ({ref}): {status}",
    "Halo {client}, terkait jadwal {service} Anda pada {date} pukul {time} {zone} ({ref}): {status}",
  ],
  ["your appointment is confirmed.", "jadwal Anda sudah dikonfirmasi."],
  [
    "your request is awaiting studio confirmation.",
    "pengajuan Anda menunggu konfirmasi studio.",
  ],
  [
    "your appointment is marked completed. Thank you.",
    "layanan Anda sudah selesai. Terima kasih.",
  ],
  ["this appointment is cancelled.", "jadwal ini sudah dibatalkan."],
  [
    "please contact the studio about your appointment.",
    "mohon hubungi studio terkait jadwal Anda.",
  ],
  [
    "Hi {studio}, group inquiry: {count} people for {service} on {date}, everyone ready by {ready} {zone}. Rien works alone, at two hours per person. Please quote a feasible consecutive schedule, location and total price.",
    "Halo {studio}, saya ingin bertanya untuk grup {count} orang dengan paket {service} pada {date}. Semua harus selesai pukul {ready} {zone}. Rien bekerja sendiri, dua jam per orang. Mohon diskusikan jadwal berurutan, lokasi dan harga totalnya.",
  ],
  [
    "Hi {studio}, I would like to send a transfer receipt for invoice {ref}. Please check and confirm my payment.",
    "Halo {studio}, saya ingin mengirim bukti transfer untuk tagihan {ref}. Mohon periksa dan konfirmasi pembayaran saya.",
  ],
  [
    "Hi {studio}, about booking {ref} for {service} on {date} at {time} {zone}: I need help with my request.",
    "Halo {studio}, saya ingin dibantu terkait booking {ref} untuk {service} pada {date} pukul {time} {zone}.",
  ],
  [
    "Hi {client}, here is your invoice from {studio}.\n\n{ref}\n{items}\n{appointment}\nTotal: {total}\nPaid: {paid}\nBalance due: {balance}\nDue: {due}\n{bank}{bookingPolicy}\nView your invoice and save as PDF:\n{url}\n\nThank you!",
    "Halo {client}, berikut tagihan Anda dari {studio}.\n\n{ref}\n{items}\n{appointment}\nTotal: {total}\nSudah dibayar: {paid}\nSisa tagihan: {balance}\nJatuh tempo: {due}\n{bank}{bookingPolicy}\nLihat tagihan dan simpan sebagai PDF:\n{url}\n\nTerima kasih!",
  ],
  [
    "Hi {client}, here is your invoice from {studio}.\n\n{ref}\n{items}\n{appointment}\nTotal: {total}\nPaid: {paid}\n\n{notice}\n\nView your invoice and save as PDF:\n{url}\n\nThank you!",
    "Halo {client}, berikut tagihan Anda dari {studio}.\n\n{ref}\n{items}\n{appointment}\nTotal: {total}\nSudah dibayar: {paid}\n\n{notice}\n\nLihat tagihan dan simpan sebagai PDF:\n{url}\n\nTerima kasih!",
  ],
  ["Appointment: {date} {time} {zone}", "Jadwal: {date} pukul {time} {zone}"],
  ["Bank details:\n{bank}", "Detail rekening:\n{bank}"],
  ["(please discuss)", "(mohon diskusikan)"],
];
for (const [en, idText] of draftTranslations)
  id[en.trim().replace(/\s+/g, " ")] = idText;
export function t(value, locale = interfaceLanguage) {
  if (locale !== "id" || typeof value !== "string") return value;
  const translated = id[value.trim().replace(/\s+/g, " ")];
  return translated
    ? value.match(/^\s*/)[0] + translated + value.match(/\s*$/)[0]
    : value
        .replace(/\b(\d+) people\b/g, "$1 orang")
        .replace(/Makeup [Oo]nly/g, "Makeup saja")
        .replace(/[Ww]ith Retouch \(max 3 hours\)/g, "dengan retouch (maks. 3 jam)");
}
export const clientText = (value) => t(value, language);
export function localize(node) {
  if (typeof node === "string") return t(node);
  if (Array.isArray(node))
    return node.map((child, index) =>
      React.isValidElement(child)
        ? React.cloneElement(localize(child), { key: child.key || index })
        : localize(child),
    );
  if (!React.isValidElement(node)) return node;
  const props = {};
  for (const attr of [
    "title",
    "label",
    "placeholder",
    "aria-label",
    "description",
  ])
    if (typeof node.props[attr] === "string") props[attr] = t(node.props[attr]);
  if (node.props.children !== undefined)
    props.children = React.Children.map(node.props.children, localize);
  return React.cloneElement(node, props);
}
export function LanguagePicker({ className = "" }) {
  return (
    <label className={`language-picker ${className}`}>
      <span>Bahasa / Language</span>
      <select
        aria-label="Bahasa / Language"
        value={language}
        onChange={(e) => {
          setStored("localStorage", "rien-language", e.target.value);
          const next = new URL(location.href);
          next.searchParams.set("lang", e.target.value);
          location.assign(next);
        }}
      >
        <option value="id">Indonesia</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
