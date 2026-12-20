import React from "react";
import { ChevronDown } from "./icons.jsx";
import { getStored, setStored } from "./storage.js";
import { bookingText } from "./booking-messages.js";
import { guidePrice, packageExclusions, rienCatalog, standbyFees } from "../shared/catalog.js";

const requestedLanguage = new URLSearchParams(location.search).get("lang");
const preferred = requestedLanguage || getStored("localStorage", "rien-language", "id");
const language = preferred === "en" ? "en" : "id";
export { language as clientLanguage };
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
  "Invoice date": "Tanggal tagihan",
  "Payment date": "Tanggal pembayaran",
  "Download invoice PDF": "Unduh PDF tagihan",
  "Remaining after deposit": "Sisa setelah DP",
  "Payment status": "Status pembayaran",
  "Appointment location": "Lokasi acara",
  "Confirmed appointment": "Jadwal dikonfirmasi",
  "Time": "Waktu",
  "Quantity": "Kuantitas",
  "Tax base (DPP)": "Dasar pengenaan pajak (DPP)",
  "This commercial invoice does not replace an official tax document.": "Tagihan komersial ini tidak menggantikan dokumen pajak resmi.",
  "Not a substitute for an official tax document.": "Bukan pengganti dokumen pajak resmi.",
  "Net payable": "Total bersih",
  "Received from": "Diterima dari",
  "Payments to date": "Total pembayaran diterima",
  "Under review": "Menunggu verifikasi",
  "Final payment due": "Batas pelunasan",
  "Payment": "Pembayaran",
  "Client": "Klien",
  "of": "dari",
  "Deposit receipt": "Kuitansi DP",
  "Final payment": "Pelunasan",
  Discount: "Diskon",
  "Final receipt": "Kuitansi pelunasan",
  "Payment receipt": "Kuitansi pembayaran",
  "Booking confirmation": "Konfirmasi jadwal",
  "Appointment awaiting confirmation": "Jadwal menunggu konfirmasi",
  "Balance after payment": "Sisa setelah pembayaran",
  "Documents": "Dokumen",
  "Preparing PDF...": "Menyiapkan PDF...",
  "PDF unavailable. Try again or use Print / save as PDF.": "PDF tidak tersedia. Coba lagi atau pilih Cetak / simpan PDF.",
  "Upload proof of transfer": "Unggah bukti transfer",
  "Only the studio owner can review your image. The balance changes after verification.": "Hanya pemilik studio yang dapat memeriksa gambar. Sisa tagihan diperbarui setelah verifikasi.",
  "Amount (IDR)": "Nominal (IDR)",
  "Transfer date": "Tanggal transfer",
  "Transfer image (JPEG, PNG, WebP)": "Bukti transfer (JPEG, PNG, WebP)",
  "Uploading...": "Mengunggah...",
  "Submit for review": "Kirim untuk diperiksa",
  "Upload failed. Refresh the invoice and check the image, amount and date.": "Gagal mengunggah. Muat ulang tagihan lalu cek gambar, nominal, dan tanggal.",
  "Deposit due now": "DP yang perlu dibayar",
  "Pay now": "Pembayaran sekarang",
  "Paid in full": "Lunas",
  "Appointment confirmed": "Jadwal dikonfirmasi",
  "Remaining after deposit:": "Sisa setelah DP:",
  "· Due": "· Jatuh tempo",
  "Transfer under review. Please do not pay again.": "Bukti transfer sedang diperiksa. Tidak perlu transfer lagi.",
  "Rien will check availability after verifying full payment.": "Rien akan mengecek jadwal setelah pembayaran penuh diverifikasi.",
  "Pause animation": "Jeda animasi",
  "Resume animation": "Lanjutkan animasi",
  "Package details": "Rincian paket",
  "Choose an available time to continue.": "Pilih jam yang tersedia untuk melanjutkan.",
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
  "Select a photo to see the makeup up close.": "Pilih foto untuk melihat detail riasan.",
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
  "Smoky eyes, glossy nude lips and a gold beaded kebaya": "Riasan mata smokey, lipstik nude mengilap, dan kebaya emas berpayet",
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
  "Event date": "Tanggal acara",
  "Toggle navigation": "Buka menu",
  Home: "Beranda",
  "Your moment,": "Momen Anda,",
  "Your moment, beautifully made.": "Riasan sepenuh hati untuk momen Anda.",
  "Makeup by Rien for brides, graduations and special occasions, in the studio or at your location in South & Central Jakarta.":
    "Makeup oleh Rien untuk pengantin, wisuda, dan acara spesial, di studio atau ke lokasi Anda di Jakarta Selatan & Pusat.",
  "Makeup artist in South & Central Jakarta": "MUA Jakarta Selatan & Pusat untuk Pengantin & Wisuda",
  "Packages & prices": "Paket & harga",
  Packages: "Paket",
  "Page sections": "Bagian halaman",
  Top: "Atas",
  "Engagement & family": "Lamaran dan keluarga",
  "How to book": "Cara memesan",
  "By appointment · Studio & on-location": "Dengan janji temu · Di studio atau ke lokasi Anda",
  "In studio or at your location": "Di studio atau di lokasi Anda",
  "For The Graduate and The Companion": "Untuk The Graduate dan The Companion",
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
  "Prices in": "Harga dalam",
  "Compare per-person prices and pick the package for your occasion.":
    "Bandingkan harga per orang dan pilih paket sesuai acara Anda.",
  "Request a time": "Ajukan jadwal",
  "Choose a date and time, then enter your details. A request doesn’t reserve the slot. Wait for Rien to check availability and send the total, including any travel fee, before you pay.":
    "Pilih tanggal dan jam, lalu isi data Anda. Pengajuan belum mengunci jadwal. Sebelum membayar, tunggu Rien mengecek jadwal dan mengirim total biaya, termasuk ongkos transport jika ada.",
  "Pay after Rien’s quote": "Bayar setelah menerima rincian biaya",
  "Pay a 50% deposit and settle the balance at least seven days before your appointment. If your appointment is seven days away or sooner, pay in full. Rien confirms your booking after checking the payment.":
    "Bayar DP 50% dan lunasi sisanya paling lambat H-7. Jika acara tinggal tujuh hari atau kurang, bayar penuh. Rien mengonfirmasi jadwal setelah mengecek pembayaran Anda.",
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
  unpaid: "Belum dibayar",
  "Appointment:": "Jadwal:",
  Issued: "Diterbitkan",
  Due: "Jatuh tempo",
  "Reference:": "Referensi:",
  "Thank you for choosing {businessName}.": "Terima kasih sudah mempercayakan makeup-nya ke {businessName}🤍",
  "Select the payment details above to copy":
    "Pilih detail pembayaran di atas untuk menyalin",
  "After transferring, send your receipt with invoice {id} to the studio. Payments are checked and recorded manually; the balance updates after the studio records your payment.":
    "Setelah transfer, unggah bukti di bawah atau kirim ke WhatsApp dengan nomor tagihan {id}. Sisa tagihan diperbarui setelah Rien memeriksa pembayaran.",
  "All services": "Semua layanan",
  Services: "Layanan",
  "Studio login": "Masuk studio",
  "Site directory": "Peta situs",
  "Back to top": "Kembali ke atas",
  "South & Central Jakarta": "Jakarta Selatan & Pusat",
  Explore: "Jelajahi",
  "Social media": "Media sosial",
    "Explore services": "Lihat layanan",
  "Current prices and dates are unavailable. You can still browse Rien’s looks and original pricelists.":
    "Harga dan jadwal terbaru belum tersedia. Anda tetap bisa melihat hasil riasan dan pricelist asli Rien.",
  "Loading current prices and dates…": "Memuat harga dan jadwal terbaru…",
  "Original pricelists": "Pricelist asli",
  "Change date or package": "Ubah jadwal atau paket",
  "{count} people": "{count} orang",
  "Find your service": "Pilih layanan",
  "Check dates": "Cek jadwal",
  Occasion: "Acara",
  Bridal: "Pengantin",
  Everyday: "Harian",
  "Signature soft glam": "Riasan soft glam",
  "The bridal experience": "Riasan pengantin",
  "Graduation glow": "Riasan wisuda",
  "Everyday elegance": "Riasan natural harian",
  "A luminous complexion, softly defined eyes, and a look that feels like you. For celebrations, dinners, and everything in between.":
    "Riasan kulit bercahaya dan mata lembut untuk pesta, makan malam, dan momen istimewa.",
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
  "Could not check Google Calendar availability. Try again.":
    "Jadwal di Google Calendar belum bisa diperiksa. Coba lagi.",
  "The studio is closed on this weekday.": "Studio tutup pada hari ini.",
  "The studio is unavailable on this date.":
    "Studio tidak tersedia pada tanggal ini.",
  "No appointment fits the remaining studio hours today.":
    "Sisa jam kerja hari ini tidak cukup. Silakan pilih hari lain.",
  "No times remain for this service. Try a nearby date.":
    "Tidak ada jam tersisa untuk layanan ini. Coba tanggal terdekat.",
  "Continue to your details": "Lanjutkan ke data diri",
  "Your name": "Nama Anda",
  "Loading contact form…": "Memuat formulir kontak…",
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
  "No payment has been taken. Unconfirmed requests expire after 24 hours unless a payment is recorded or a transfer is under review. Your notes are saved in the studio; they are not included in the WhatsApp draft for privacy. If you have not heard back, contact the studio before requesting again.":
    "Belum ada pembayaran. Pengajuan tanpa konfirmasi kedaluwarsa setelah 24 jam, kecuali jika pembayaran sudah tercatat atau bukti transfer sedang diperiksa. Catatan Anda tersimpan di studio dan tidak disertakan dalam draf WhatsApp. Hubungi studio jika belum mendapat kabar sebelum mengajukan ulang.",
  "Send the details on WhatsApp (optional)": "Kirim detail via WhatsApp (opsional)",
  "Back to services": "Kembali ke layanan",
  "View booking status": "Lihat status pengajuan",
  "How many people?": "Untuk berapa orang?",
  "1 person": "1 orang",
  "5+ people (group inquiry)": "5+ orang (tanya grup)",
  "Everyone ready by": "Semua harus siap pukul",
  "Group quote required. No slot will be booked.":
    "Grup perlu penawaran khusus. Jadwal belum dipesan.",
  "Ask for a group quote": "Minta penawaran grup",
  "Contact the studio directly for a group quote before requesting.":
    "Hubungi studio untuk penawaran grup sebelum mengajukan.",
  "By sending this request, you agree to be contacted by the studio about your booking. No payment is taken here.":
    "Dengan mengirim pengajuan, Anda setuju dihubungi studio mengenai pemesanan ini. Tidak ada pembayaran di halaman ini.",
  "Print / save as PDF": "Cetak / simpan PDF",
  "Book again / browse services": "Pesan lagi / lihat layanan",
  "Billed To": "Ditagihkan kepada",
  "Billed By": "Ditagihkan oleh",
  "Contract / SPK": "Kontrak / SPK",
  "Service period": "Periode jasa",
  "Amount in words": "Terbilang",
  "Save to calendar": "Simpan ke kalender",
  "Open Maps": "Buka peta",
  "Preparation guide": "Panduan persiapan",
  "Calendar copies do not update when the appointment changes.": "Salinan kalender tidak diperbarui otomatis jika jadwal berubah.",
  "Refund recorded": "Pengembalian dana tercatat",
  "Hello {studio}, please confirm receipt of our payment for invoice {ref}. Thank you.":
    "Yth. {studio}, mohon konfirmasi penerimaan pembayaran kami untuk invoice {ref}. Terima kasih.",
  "Please include the invoice number with your payment confirmation.":
    "Mohon cantumkan nomor invoice saat mengirimkan bukti pembayaran.",
  "Issued by": "Diterbitkan oleh",
  Collaboration: "Kolaborasi",
  "Total payable": "Total yang harus dibayar",
  "Payment terms": "Ketentuan pembayaran",
  "Thank you for your trust and collaboration.": "Terima kasih atas kepercayaan dan kerja samanya.",
  Appointment: "Jadwal",
  "Transport fee": "Biaya transportasi",
  Invoice: "Tagihan",
  Description: "Keterangan",
  Amount: "Jumlah",
  Total: "Total",
  "Payment received": "Pembayaran diterima",
  "Balance due": "Sisa tagihan",
  "This booking is cancelled or expired. Please do not make a payment for this invoice.":
    "Booking ini sudah dibatalkan atau kedaluwarsa. Mohon tidak melakukan pembayaran untuk invoice ini.",
  "This invoice has been cancelled. Please do not make a payment.":
    "Invoice ini sudah dibatalkan. Mohon tidak melakukan pembayaran.",
  "Payment details": "Detail pembayaran",
  "Payment history": "Riwayat pembayaran",
  "Copy payment details": "Salin detail pembayaran",
  "Payment details copied": "Detail pembayaran disalin",
  "Contact studio about payment": "Hubungi studio soal pembayaran",
  "Invoice not found.": "Tagihan tidak ditemukan.",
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
  "Full screen": "Layar penuh",
  "Show photo": "Tampilkan foto",
  "Anyone with the link can view this invoice. When printing, turn off headers and footers to keep the link private.":
    "Siapa pun yang memiliki tautan bisa melihat tagihan ini. Saat mencetak, matikan “Header dan footer” agar tautan tidak ikut tercetak.",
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
    "Hi {studio}, group inquiry: {count} people for {service} on {date}, everyone ready by {ready}. Rien works alone, at two hours per person. Please quote a feasible consecutive schedule, location and total price.",
    "Halo kak Rien, saya mau tanya jadwal untuk grup {count} orang ya kak.\n\n*Paket:* {service}\n*Tanggal:* {date}\n*Selesai makeup:* {ready}\n\nMohon info jadwal yang tersedia dan estimasi total biayanya ya kak. Terima kasih!",
  ],
  [
    "Hi {studio}, I would like to send a transfer receipt for invoice {ref}. Please check and confirm my payment.",
    "Halo kak Rien, ini bukti transfer untuk invoice *{ref}* ya kak.\n\nMohon dicek dan dikonfirmasi. Terima kasih!",
  ],
  [
    "Hi {studio}, about booking {ref} for {service} on {date} at {time} {zone}: I need help with my request.",
    "Halo kak Rien, saya mau tanya terkait booking *{ref}* ya kak.\n\n*Paket:* {service}\n*Jadwal:* {date} pukul {time} {zone}",
  ],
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
export function LanguagePicker({ className = "", hideLabel = false }) {
  return (
    <label className={`language-picker ${className}`}>
      <span className={hideLabel ? "sr-only" : undefined}>Bahasa / Language</span>
      <span className="language-control">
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
        <ChevronDown className="language-chevron" size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
    </label>
  );
}
