# گُردیه (Commerce OS) — راهنمای استقرار و امنیت روی لیارا (Liara PaaS)

این سند راهنمای گام‌به‌گام استقرار نسخه‌ی سخت‌سازی‌شده‌ی فروشگاه گُردیه در **لیارا** (یا سرورهای داکر/لینوکس) است.

---

## ۱. پیش‌نیازهای سخت‌سازی‌شده (Production Checklist)

برای راه‌اندازی فروش واقعی B2C، باید کلیدهای امنیتی زیر در محیط سرور تنظیم شوند و متغیر `STRICT_PRODUCTION_ENV=true` فعال گردد. در این حالت (یا در صورت وجود هرگونه کلید ضعیف/لو‌رفته، یا وجود فایل دیتابیس قبلی بدون کلید هم‌خوان یا عدم امکان نوشتن `.master_vault.key` روی دیسک)، سرور به‌صورت **Fail-Closed** متوقف می‌شود و استارت نمی‌خورد:

- `STRICT_PRODUCTION_ENV=true`: اجباری‌کردن حضور صریح همه‌ی کلیدهای زیر در محیط Production و غیرفعال‌سازی فرم ثبت رمز اولیه (`/admin/bootstrap-claim`)
- `ADMIN_SECRET_KEY`: حداقل ۲۴ کاراکتر تصادفی (`openssl rand -hex 24`)
- `ADMIN_PASSWORD`: حداقل ۱۲ کاراکتر (`openssl rand -base64 16`) — رمز ورود به پنل `/admin` و `/tasks` با نام کاربری `admin`
- `DB_ENCRYPTION_KEY`: کلید ۶۴ کاراکتری هگز (`openssl rand -hex 32`) برای رمزنگاری AES-256-GCM اطلاعات حساس در SQLite
- `PAYMENT_GATEWAY_SECRET`: کلید ۶۴ کاراکتری هگز (`openssl rand -hex 32`) برای امضای HMAC کال‌بک‌های درگاه پرداخت

> **تذکر مهم درباره کلید رمزنگاری (`CryptoVault`)**: اگر فایل دیتابیس قبلی (`commerce.db`) از قبل روی دیسک وجود داشته باشد و `DB_ENCRYPTION_KEY` (یا فایل `.master_vault.key` معتبر غیراز بذر آزمایشی) در دسترس نباشد، سرور **هرگز** کلید تصادفی جایگزین نمی‌سازد و با خطای `FATAL` متوقف می‌شود تا داده‌های رمزنگاری‌شده قبلی از دست نروند. تنها در راه‌اندازی کاملاً خام (`!existingDbExists`) و بدون `STRICT_PRODUCTION_ENV=true`، یک کلید CSPRNG ۲۵۶بیتی ایجاد و در `.master_vault.key` روی دیسک ذخیره می‌شود؛ اگر دیسک قابل نوشتن نباشد، سرور متوقف می‌شود (هرگز در حافظه کلید موقت نگهداری نمی‌شود). همچنین در صورت تنظیم‌نشدن `PAYMENT_GATEWAY_SECRET` بدون `STRICT_PRODUCTION_ENV=true`، مسیر وب‌هوک `/api/v1/payment/callback` با کد `503` بسته می‌ماند.

---

## ۲. تنظیم دیسک پایدار و دیتابیس در لیارا

1. **ساخت دیسک پایدار (`commerce-data`)**:
   - در پنل لیارا به بخش **دیسک‌ها** بروید و دیسکی با نام `commerce-data` (پیشنهادی حداقل ۲ گیگابایت) بسازید.
   - این دیسک طبق فایل `liara.json` روی مسیر `/data` مونت می‌شود.
   - فایل دیتابیس SQLite در مسیر `/data/commerce.db` و فایل‌های آپلودشده در مسیر `/data/uploads` نگه‌داری می‌شوند (مسیر `/uploads/*` به‌صورت خودکار توسط سرور سرو می‌شود).
   - **توجه**: به دلیل استفاده از SQLite در حالت WAL، تعداد نمونه (Replicas) برنامه باید روی **۱** باقی بماند.

2. **دیتابیس PostgreSQL برای CMS**:
   - از بخش دیتابیس‌های لیارا یک **PostgreSQL** بسازید و رشته اتصال آن را در متغیر `DATABASE_URL` یا `LIARA_POSTGRES_URL` قرار دهید تا اسناد، مقالات و تاریخچه تغییرات CMS پس از ری‌استارت حفظ شوند.

---

## ۳. متغیرهای محیطی پیشنهادی در کنسول لیارا

```env
NODE_ENV=production
STRICT_PRODUCTION_ENV=true
PORT=3000
APP_URL=https://gordiyeh.ir
SITE_URL=https://gordiyeh.ir
TRUST_PROXY_HOPS=1
COMMERCE_DB_PATH=/data/commerce.db
UPLOADS_DIR=/data/uploads
DB_ENCRYPTION_KEY=<خروجی openssl rand -hex 32>
DB_ENCRYPTION_KEY_ID=k1
ADMIN_SECRET_KEY=<خروجی openssl rand -hex 24>
ADMIN_PASSWORD=<رمز قوی حداقل ۱۲ کاراکتر>
SESSION_SECRET=<اختیاری: خروجی openssl rand -hex 24>
PAYMENT_GATEWAY_SECRET=<خروجی openssl rand -hex 32>
DATABASE_URL=<آدرس اتصال PostgreSQL لیارا>
WEBHOOK_ALLOW_LOOPBACK=false
GEMINI_API_KEY=<کلید Gemini در صورت استفاده از چت هوشمند>
```

---

## ۴. درگاه پرداخت بانکی و تایید تراکنش (Zarinpal / Zibal / IDPay)

- پس از بازگشت کاربر از صفحه بانک با پارامتر `?payment_callback=1&...`، فرانت‌اند به‌صورت خودکار درخواست استعلام سرور-به-سرور را به `POST /api/v1/payment/verify` می‌فرستد.
- در صورت ناموفق بودن یا لغو پرداخت، موجودی کالاهای رزروشده با رمزگشایی امن سفارش بلافاصله به انبار برگردانده می‌شود.
- مرچنت‌کد درگاه را می‌توانید در `/admin` بخش تنظیمات (ذخیره با رمزنگاری AES-256-GCM) یا از طریق متغیرهای محیطی تنظیم کنید.

---

## ۵. استقرار با Liara CLI

```bash
npm i -g @liara/cli
liara login
liara deploy
```

فایل `liara.json` به‌صورت خودکار پلتفرم `node` (نسخه‌ی `>=22.13.0` تعریف‌شده در `package.json`)، پورت `3000`، دستور بیلد `npm run build` و مونت دیسک `commerce-data -> /data` را تنظیم می‌کند.
