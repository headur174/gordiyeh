# دامنه محلی ارسال گوردیه

## هدف و مرز اعتماد

دیتابیس گوردیه منبع اصلی و دائمی سفارش، مرسوله، اقلام بسته، رهگیری و دفتر مالی حمل است. تاپین یا شرکت حمل دیگر فقط Provider بیرونی است؛ قطع سرویس، حذف حساب یا تغییر Provider نباید سوابق گوردیه را حذف کند.

این مرحله فقط دامنه داده و قواعد محلی را ایجاد می‌کند. در آن هیچ درخواست شبکه‌ای به Tapin زده نمی‌شود، هیچ مرسوله‌ای در سرویس بیرونی ثبت نمی‌شود و هیچ Token یا Secret واقعی لازم نیست.

## مدل داده

- `shipping_origins`: مبدأهای انبار/تأمین‌کننده و نشانی رمزنگاری‌شده.
- `shipping_supplier_origin_defaults`: یک مبدأ پیش‌فرض صریح و یکتا برای هر تأمین‌کننده و یک مبدأ جدا برای انبار گوردیه.
- `shipping_order_origin_snapshots`: Snapshot رمزنگاری‌شدهٔ نشانی، تماس و Shop ID زمان خرید برای هر قلم سفارش؛ این اطلاعات در JSON عمومی سفارش قرار نمی‌گیرد.
- `shipping_origin_accounts`: نگاشت مبدأ به Provider و Shop ID خارجی. این جدول عمداً ستون Token، Password، API Key یا Secret ندارد.
- `shipping_quotes`: نرخ/سرویس استعلام‌شده، واحد مبلغ، زمان انقضا و Snapshot رمزنگاری‌شده درخواست و پاسخ.
- `shipping_shipments`: مرسوله مستقل متصل به سفارش، مبدأ، quote و Provider؛ یک سفارش می‌تواند چند مرسوله داشته باشد.
- `shipping_shipment_items`: اقلام و تعداد هر مرسوله با Snapshot رمزنگاری‌شده.
- `shipping_shipment_events`: تاریخچه افزایشی و یکتای رهگیری با زمان رخداد منبع و زمان دریافت محلی.
- `shipping_financial_entries`: دفتر مالی افزایشی هزینه/اعتبار حمل با مبلغ صحیح، IRT و کلید یکتا.

## قواعد داده و عملیات

1. ثبت مرسوله با `idempotencyKey` انجام می‌شود. تکرار همان درخواست برای همان سفارش و مبدأ، همان مرسوله را برمی‌گرداند؛ استفاده از همان کلید برای سفارش/مبدأ دیگر خطا است.
2. Quote باید با مبدأ و Provider مرسوله سازگار و در لحظه ثبت مرسوله منقضی‌نشده باشد.
3. مبلغ‌ها integer و با واحد `IRT` ذخیره می‌شوند. تبدیل ریال/تومان باید فقط در مرز API و با قرارداد تأییدشده Provider انجام شود؛ حدس یا تبدیل ضمنی ممنوع است.
4. نشانی گیرنده، مبدأ، تماس و Snapshotهای کالا با `CryptoVault` رمزنگاری می‌شوند.
5. Token و Secret حمل فقط در Secret/Environment امن زمان اجرا قرار می‌گیرند؛ هیچ‌وقت در جدول account، JSON تنظیمات، Git، log یا چت ذخیره نمی‌شوند.
6. Booking و ثبت نتایج بیرونی باید idempotent باشد؛ شناسه خارجی، بارکد و کد رهگیری پس از ثبت قابل تعویض با شناسه دیگر نیستند.
7. همه رخدادها حتی اگر دیررس یا تکراری باشند برای حسابرسی محلی نگهداری می‌شوند. رخداد تکراری بر اساس `shipmentId + dedupeKey` حذف تکراری می‌شود؛ رخداد قدیمی‌تر از آخرین رخداد مؤثر، وضعیت فعلی را عقب نمی‌برد.
8. رویداد وضعیت فقط طبق state machine مجاز وضعیت مرسوله را تغییر می‌دهد؛ نگهداری raw status از تبدیل گمراه‌کننده جلوگیری می‌کند.
9. دفتر مالی فقط سند append-only می‌پذیرد. اصلاح با سند جبرانی انجام می‌شود؛ مبلغ منفی یا ارز دیگر رد می‌شود.
10. مسیر `MANUAL` برای ثبت دستی carrier/tracking پشتیبانی می‌شود، اما قیمت یا وضعیت جعلی تولید نمی‌کند.

## اطلاعات رسمی لازم پیش از اتصال واقعی تاپین

پیش از پیاده‌سازی Adapter عملیاتی، Issueهای موجود #8 تا #12 باید با قرارداد جاری API و حساب واقعی فروشگاه تطبیق داده شوند:
- دسترسی سرویس و روش احراز هویت/محدودیت IP.
- Shop ID مرتبط با هر مبدأ واقعی.
- قرارداد استعلام نرخ، پارامترهای دقیق، واحد پول و زمان اعتبار.
- پوشش واقعی استان/شهر، Carrier و Service در هر مبدأ.
- شرایط فعال‌سازی، شارژ پنل و هزینه‌های Provider.
- قرارداد Booking، شناسه، بارکد، Label و idempotency سمت Provider.
- وب‌هوک/پولینگ رهگیری، امضای رویداد و نگاشت وضعیت‌ها.

تا زمانی که قرارداد و Stage تأیید نشده، قیمت ثابت/ساختگی به Checkout برنمی‌گردد و هیچ API عملیاتی فراخوانی نمی‌شود.

## فعال‌سازی، مهاجرت و بازگشت

- Migration فقط `CREATE TABLE/INDEX IF NOT EXISTS` است و داده سفارش موجود را تغییر نمی‌دهد.
- قبل از Production باید Backup واقعی و آزمون Restore روی محیط ایزوله تأیید شود (Epic تاپین #22).
- Rollback امن این مرحله، خاموش‌کردن Feature/Provider و بازگشت کد است؛ جدول‌ها و سوابق جدید حذف نمی‌شوند.
- هیچ Migration روی دیتابیس Production، تنظیم Liara، Secret، Merge یا Deploy در این PR اجرا نمی‌شود.

## تست

`npm run test:shipping` روی SQLite حافظه‌ای، migration تکراری، رمزنگاری Snapshot، منع ذخیره Token، quote منقضی، چند مرسوله برای یک سفارش، idempotency، تاریخچه دیررس/تکراری و دفتر مالی را بررسی می‌کند.

## پنل مدیریتی مبدأ و مرسوله — وضعیت PR #26

### مسیرهای محلی مدیر
این مسیرها زیر `/api/v1/admin/shipping` و با مجوز `orders.operations` یا `suppliers.manage` محافظت شده‌اند:

- `GET /origins`: فهرست مبدأها همراه با وضعیت اتصال Provider، بدون برگرداندن settings یا Secret.
- `POST /origins`: ایجاد مبدأ با عنوان، تأمین‌کننده، استان، شهر، نشانی، کدپستی و تماس مسئول.
- `PATCH /origins/:id`: ویرایش یا فعال/غیرفعال‌کردن مبدأ.
- `PUT /origins/:id/provider-account`: نگاشت Provider و Shop ID. ثبت Shop ID به‌تنهایی وضعیت را VERIFIED یا enabled نمی‌کند.
- `POST /origins/:id/verify-tapin`: اعتبارسنجی سمت سرور از endpoint رسمی جزئیات فروشگاه v2؛ هم کد عددی مستند endpoint (۱) و هم متن صریح `status_display=فعال` باید برقرار باشد و کدپستی پاسخ با مبدأ محلی برابر شود. چون فهرست کلی API دربارهٔ کد فعال اختلاف دارد، پاسخ مبهم fail-closed است. تا پیش از تنظیم هدر احراز هویت واقعی v2 در محیط امن، endpoint با 503 متوقف می‌شود.
- `GET /shipping/tapin/province-tree`: دریافت درخت رسمی استان/شهر از API عمومی تاپین، با cache سمت سرور شش‌ساعته.
- `POST /admin/shipping/orders/:orderId/tapin-quote`: استعلام public rate فقط برای اقلام یک مبدأ، با کنترل Snapshot، تأمین‌کننده، حساب تأییدشده و کد مقصد رسمی. پاسخ با برچسب `TAPIN_UNSPECIFIED` و ثبت Audit برمی‌گردد و عمداً در پرداخت/کیف پول/دفتر مالی اعمال نمی‌شود تا واحد پول روشن شود.
- تست Hybrid یک HTTP mock loopback ایزوله برای Shop Detail، درخت شهر و استعلام قیمت بالا می‌آورد؛ تست‌ها routeهای واقعی و Header احراز هویت را با داده ساختگی می‌سنجند و هیچ اتصال خارجی به حساب تاپین برقرار نمی‌کنند. HTTP loopback فقط وقتی `NODE_ENV=test` است پذیرفته می‌شود؛ Production همچنان HTTPS اجباری دارد.
- `PUT /origins/:id/default`: تعیین صریح مبدأ پیش‌فرض برای تأمین‌کنندهٔ همان مبدأ یا انبار اصلی گوردیه؛ عملیات ثبت و حسابرسی می‌شود.
- `GET /shipments`: فهرست با فیلتر order، origin، supplier، provider، status و بازه زمانی.
- `GET /shipments/:id`: جزئیات Snapshot، Quote summary، اقلام، رخدادهای timeline و دفتر مالی.
- `PATCH /shipments/:id/manual-tracking`: ثبت حامل و کد رهگیری فقط برای Provider از نوع MANUAL.
- `POST /shipments/:id/events`: ثبت دستی رخداد وضعیت فقط برای Shipment از نوع MANUAL و مطابق State Machine.

### الزامات ثبت مبدأ
استان، شهر، نشانی، کدپستی دقیقاً ده‌رقمی، نام مسئول و شماره تماس معتبر الزامی هستند. اطلاعات نشانی/تماس در دیتابیس رمزنگاری می‌شوند. تغییر مبدأ روی Snapshot مرسوله‌های قبلی اثر نمی‌گذارد.


### ساخت مرسوله دستی از سفارش موجود

مسیر محلی `POST /api/v1/admin/shipping/shipments/from-order` برای نقش دارای `orders.operations:EDIT` فعال است. مرورگر فقط orderId/orderNumber، originId، انتخاب قلم/تعداد و مشخصات بسته را می‌فرستد؛ Backend نام/تلفن/نشانی/اقلام را از `orders.data` رمزگشایی می‌کند.

- فقط وضعیت‌های `PAID`، `FULFILLING` و `SHIPPED` پذیرفته می‌شوند.
- `GET /api/v1/admin/shipping/orders/:orderId/dispatch-preview` مقدار سفارش، تخصیص قبلی و مقدار باقیمانده هر قلم را نشان می‌دهد.
- هنگام ایجاد Shipment، مقدار تخصیص‌یافته زیر `BEGIN IMMEDIATE` دوباره از `shipping_shipment_items` و مرسوله‌های قبلی محاسبه می‌شود. در نتیجه دو اپراتور نمی‌توانند هم‌زمان یک تعداد را دوباره تخصیص دهند.
- مرسوله دوم برای همان سفارش باید با Idempotency Key مستقل ساخته شود؛ Retry همان درخواست و همان Key همان Shipment قبلی را بازمی‌گرداند.
- وضعیت اولیه برای Provider دستی `MANUAL_REQUIRED` است. این کار هیچ Quote یا Booking ساختگی ایجاد نمی‌کند.
- Shipment PII و جزییات فقط با `orders.operations` قابل مشاهده‌اند. نقش دارای صرفاً `suppliers.manage` فقط بخش Originهای مجاز را می‌بیند.

### ساخت Shipment از سفارش

در پنل `ShippingShipmentsManager` مدیر دارای مجوز `orders.operations:EDIT` می‌تواند سفارش موجود را جست‌وجو کند و پیش‌نمایش اقلام/مقدار قابل ارسال را ببیند.

- endpoint پیش‌نمایش: `GET /api/v1/admin/shipping/orders/:orderId/dispatch-preview`
- endpoint ساخت: `POST /api/v1/admin/shipping/shipments/from-order`
- اطلاعات گیرنده و اقلام از `orders.data` رمزگشایی می‌شوند؛ UI حق ارسال PII یا قیمت دلخواه ندارد.
- وضعیت سفارش باید در مجموعه وضعیت‌های مجاز Fulfillment باشد. سفارش پرداخت‌نشده، لغوشده یا Refundشده پذیرفته نمی‌شود.
- کلید قلم بر اساس شناسه پایدار Order Item و در صورت نبود آن Product ID/SKU انتخاب می‌شود.
- Checkout شناسه و نام تأمین‌کننده Offer منتخب و مبدأ پیش‌فرض فعال آن را از دیتابیس سمت سرور در Snapshot هر قلم سفارش نگه می‌دارد؛ مقدار ارسالی مرورگر مبنا نیست. در نبود نگاشت واقعی، مقدار مبدأ خالی می‌ماند و هیچ پیش‌فرضی حدس زده نمی‌شود.
- تغییر مبدأ پیش‌فرض، نشانی یا Shop ID فقط روی سفارش‌های جدید اثر دارد؛ Snapshot رمزنگاری‌شدهٔ زمان خرید برای سفارش قدیمی نگه‌داری می‌شود و تغییر بعدی نگاشت یا اطلاعات مبدأ آن را جابه‌جا نمی‌کند.
- اگر هنگام Checkout مبدأ پیش‌فرض وجود نداشته باشد، سفارش با Snapshot صریح «مبدأ پیکربندی نشده» ثبت می‌شود و ساخت مرسوله از مبدأ جدیدِ بعدی بدون اقدام صریح مدیر رد خواهد شد.
- مدیر دارای مجوز عملیات سفارش می‌تواند فقط برای اقلام بدون Snapshot و بدون مرسوله قبلی، مبدأ منطبق با شناسه تأمین‌کننده را همراه دلیل ثبت کند. این اصلاح با برچسب «پس از خرید»، نام مدیر و زمان در Snapshot رمزنگاری‌شده ذخیره و در عملیات مدیریتی حسابرسی می‌شود؛ Snapshot معتبر یا مرسوله ایجادشده قابل بازنویسی نیست.
- هنگام ساخت مرسوله، شناسه تأمین‌کننده هر قلم با شناسه تأمین‌کننده مبدأ تطبیق داده می‌شود. انتخاب مبدأ تأمین‌کننده دیگر رد می‌شود؛ اقلام چندتأمین‌کننده باید در مرسوله‌های مستقل قرار گیرند.
- قلم‌های سفارش قدیمی که Snapshot تأمین‌کننده ندارند فقط می‌توانند با مبدأ بدون انتساب تأمین‌کننده مدیریت شوند؛ مبدأ تأمین‌کننده برای آن‌ها به‌صورت حدسی پذیرفته نمی‌شود.
- مجموع تعداد قبلاً تخصیص‌یافته از تمام Shipmentهای غیرلغوشده محاسبه می‌شود؛ بررسی و درج Shipment در یک تراکنش `BEGIN IMMEDIATE` انجام می‌شود.
- ساخت فقط Provider نوع `MANUAL` را می‌سازد و Shipment در وضعیت `MANUAL_REQUIRED` می‌ماند تا اطلاعات حامل/رهگیری توسط اپراتور ثبت شود.
- Retry همان درخواست با Idempotency Key و fingerprint یکسان همان Shipment را برمی‌گرداند؛ استفاده دوباره از همان Key با payload متفاوت رد می‌شود.
- Booking یا Quote تاپین از این endpoint انجام نمی‌شود.

### کنترل‌های رهگیری دستی
ثبت حامل، نوع سرویس، رهگیری و رخداد وضعیت باید همراه actor و دلیل انجام شود. عملیات دستی در جدول Admin Operation Log با before/after وضعیت ثبت می‌شوند. داده‌های Booking و رخداد در تراکنش اتمیک ثبت می‌شوند؛ کلید dedupe از تکرار همان کد رهگیری جلوگیری می‌کند و شروط SQL جلوی overwrite هم‌زمان کد رهگیری، بارکد یا شرکت حمل را می‌گیرند.

### محدودیت‌های فعلی پنل
پنل Shipment محلی را فهرست و timeline را نمایش می‌دهد. برای Provider تاپین فقط داده‌های ذخیره‌شده را نمایش می‌دهد و ادعای آخرین sync زنده ندارد. Quote مجدد، Booking/Label، Polling/Webhook، Retry شبکه و Cancel/Return تا زمان دریافت قرارداد و دسترسی Stage تاپین فعال نشده‌اند.

## SQLite Backup & Offsite Status

### عملیات دستی کنترل‌شده (فقط محیط غیر Production)

متغیرهای `BACKUP_S3_ENDPOINT`، `BACKUP_S3_BUCKET`، `BACKUP_S3_ACCESS_KEY_ID` و `BACKUP_S3_SECRET_ACCESS_KEY` باید فقط در Secret/Environment امن runtime تنظیم شوند. کلید مخصوص Bucket با کمترین دسترسی لازم ساخته شود. مقدارها در command line، Git، log یا چت قرار نگیرند.

- ساخت Snapshot محلی و در صورت پیکربندی، Upload هم‌زمان S3: `npm run backup:local`
- Restore محلی به مسیر جدید: `RESTORE_CONFIRM=YES npm run restore:staging -- /data/backups/<backup-file>.db /tmp/gordiyeh-restore.db`
- Restore از S3 به مسیر جدید (کلید دقیق از `offsiteKey` در sidecar/Manifest برداشته شود): `RESTORE_CONFIRM=YES npm run restore:staging -- s3://<private-bucket>/<offsiteKey> /tmp/gordiyeh-offsite-restore.db`

Restore در `NODE_ENV=production` عمداً مسدود است. مقصد باید خالی و متفاوت از `COMMERCE_DB_PATH` باشد؛ بعد از Restore، تعداد رکوردها، foreign-key check و مسیرهای حیاتی برنامه در محیط staging بررسی شوند. این دستور هیچ‌گاه دیتابیس زنده را جایگزین نمی‌کند.


- Local backup uses SQLite `VACUUM INTO` and is WAL-consistent. Backup targets are never overwritten.
- Staging restore refuses existing DB/WAL/SHM targets and never replaces `COMMERCE_DB_PATH`.
- Local scheduling is opt-in via `DB_BACKUP_ENABLED=true`; default interval is 24 hours and default local retention is 14 days.
- Offsite upload uses a configurable S3-compatible endpoint, bucket and environment-only credentials. Both scheduled and manual local backup commands upload the SQLite snapshot and its JSON sidecar; status is `UPLOADED` only after both operations succeed.
- Each snapshot sidecar records size and SHA-256. The restore path verifies both before creating a new staging DB. S3 downloads use SigV4, HTTPS, a temporary 0600 file and atomic no-overwrite publication.
- S3 keys are stored exactly in `offsiteKey`; the configured prefix is applied once, followed by `YYYY-MM/backup-file.db`.
- Every run is persisted to `backup-history.jsonl` on the same local disk (2 MB cap + one rotated file) and surfaced through a read-only admin status API.
- An authorized system admin can trigger a manual snapshot through the admin settings panel; this action is audit-logged and does not restore/replace the production DB.
- Local Retention is automated; remote Object Storage Lifecycle/Retention still requires configuration in the Bucket console.
- No real Liara bucket, access key, offsite upload, Production restore or Production environment change has been performed.
