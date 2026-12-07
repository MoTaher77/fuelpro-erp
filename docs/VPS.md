# VPS — تشغيل FuelPro على سيرفر حقيقي
آخر تحقق: 2026-11-26 (0.29.0)؛ محرك PDF الاختياري أُضيف في 0.57.0. الملفات: `deploy/vps/`. القرار: ADR-26.
المطلوب: سيرفر **Ubuntu 22.04 / 24.04 أو Debian 12**، ذاكرة 1 GB على الأقل (2 GB أفضل)، قرص 20 GB، ودخول SSH بمستخدم له `sudo`.
يكفي سيرفر صغير (1–2 vCPU): البرنامج عملية Node واحدة وقاعدة SQLite واحدة.

## ما يجهزه سكربت التثبيت
| | |
|---|---|
| Node.js 22 | النسخة الرسمية من nodejs.org بعد التحقق من بصمتها SHA-256 |
| المستخدم `fuelpro` | البرنامج يعمل به، ولا يكتب إلا في `/var/lib/fuelpro` (قيود systemd) |
| الكود | `/opt/fuelpro` من GitHub بمفتاح نشر للقراءة فقط |
| البيانات | `/var/lib/fuelpro/fuelpro.db`، النسخ اليومية في `backups/` (يحتفظ بآخر 30)، والملفات الواردة في `incoming/` |
| الإعدادات والأسرار | `/etc/fuelpro/fuelpro.env` (صلاحية 640): `APP_SECRET` عشوائي، `REGISTRATION=first` |
| محرك PDF (اختياري، 0.57.0) | `@napi-rs/canvas` في `/opt/fuelpro/node_modules`، يثبّته `deploy/vps/engine.sh` ويجرّبه قبل أن يعتمده؛ يرسم به الخادم ملف «تيليجرام PDF» (القسم 3ب) |
| مكتبة واتساب عبر QR (اختيارية، 0.59.0) | `@whiskeysockets/baileys` يثبّتها `engine.sh` نفسه مع محرك PDF؛ مفاتيح الربط في `waweb/` بجانب قاعدة البيانات (`docs/WHATSAPP.md` §2د) |
| HTTPS | Caddy بشهادة Let's Encrypt تلقائية، والبرنامج يستمع على `127.0.0.1:3000` فقط |
| الجدار الناري | SSH و80 و443 فقط |
| تحديثات الأمان | `unattended-upgrades` |

## 0) الطريق الأسرع: أمران تلصقهما في طرفية السيرفر (من الهاتف أيضاً)
ادخل إلى السيرفر بمستخدم root، إما من «Console» في لوحة شركة الاستضافة، أو من تطبيق SSH على الهاتف مثل Termius.
**الأمر 1** — يجهّز git ويصنع مفتاح قراءة ويطبعه:
```
apt-get update -y && apt-get install -y git openssh-client && mkdir -p /root/.ssh && ([ -f /root/.ssh/fuelpro_deploy ] || ssh-keygen -q -t ed25519 -N "" -f /root/.ssh/fuelpro_deploy -C fuelpro-vps) && cat /root/.ssh/fuelpro_deploy.pub
```
انسخ السطر الذي يبدأ بـ`ssh-ed25519`، ثم في GitHub: المستودع ← Settings ← Deploy keys ← Add deploy key. الصق المفتاح **دون** تفعيل «Allow write access».
**الأمر 2** — يجلب الكود ويثبّت كل شيء:
```
export GIT_SSH_COMMAND="ssh -i /root/.ssh/fuelpro_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" && rm -rf /root/fuelpro-src && git clone -q git@github.com:MoTaher77/fuelpro-erp.git /root/fuelpro-src && cd /root/fuelpro-src && ([ -f deploy/vps/install.sh ] || git checkout -q claude/wonderful-pascal-jfuqxu) && bash deploy/vps/install.sh --branch "$(git rev-parse --abbrev-ref HEAD)"
```
بعده يكون البرنامج على `https://<IP-بشرطات>.sslip.io`، مثلاً `https://212-90-120-15.sslip.io`. أضف `--domain fuel.example.com` آخر الأمر إن كان لديك نطاق.
بعد التثبيت غيّر كلمة مرور root بالأمر `passwd`، خصوصاً إن كانت قد كُتبت في أي محادثة أو رسالة.

## 1) التثبيت (مرة واحدة)
1. **اسم النطاق (مستحسن):** أنشئ سجل DNS من نوع `A` يشير إلى IP السيرفر، مثلاً `fuel.example.com`. بدونه يستخدم السكربت `<ip>.sslip.io` (يعمل بـHTTPS، لكنه ليس اسماً تجارياً).
2. انسخ السكربت إلى السيرفر. المستودع خاص، فانسخه من اللابتوب:
   ```
   scp deploy\vps\install.sh ubuntu@<IP>:
   ```
3. على السيرفر:
   ```
   sudo bash install.sh --domain fuel.example.com --email you@example.com
   ```
   سيطبع السكربت **مفتاح نشر**. أضفه في GitHub: المستودع ← Settings ← Deploy keys ← Add deploy key، **دون** تفعيل «Allow write access»، ثم اضغط Enter.
4. افتح `https://fuel.example.com`.

## 2) البيانات: اختر واحداً
**أ) سيرفر جديد فارغ:** افتح العنوان وأنشئ المنشأة. يُسمح بأول منشأة فقط ثم يُغلق التسجيل (`REGISTRATION=first`). بعدها يضيف المالك المستخدمين من «المستخدمون».

**ب) نقل بيانات محطة التميز من اللابتوب:** هذا قرارك أنت كل مرة (CLAUDE.md §5).
1. على اللابتوب (PowerShell داخل `C:\Users\Moham\FuelPro`):
   ```
   powershell -ExecutionPolicy Bypass -File deploy\vps\laptop-send-data.ps1 -Server ubuntu@<IP>
   ```
   يصنع نسخة احتياطية جديدة ويرسلها مع `data\app-secret.txt` عبر SSH. لا يغيّر ولا يحذف شيئاً على اللابتوب.
2. على السيرفر (الأمر يطبعه السكربت السابق):
   ```
   sudo fuelpro-restore /var/lib/fuelpro/incoming/<file>.db --app-secret-file /var/lib/fuelpro/incoming/app-secret.txt
   ```
   يفحص الملف أولاً: سلامة SQLite، وتوازن القيود، والمخزون، وأرصدة العملاء والموردين. ثم يطلب كتابة `yes`، ويحتفظ بقاعدة السيرفر السابقة، ثم يشغّل ويفحص مرة أخرى.
3. **مهم:** من لحظة النقل يُدخل الجميع البيانات على السيرفر فقط، حتى من اللابتوب عبر المتصفح، وإلا صار عندك دفتران مختلفان. لا يوجد تزامن بين اللابتوب والسيرفر.

## 2ج) اسم نطاق خاص بدل sslip.io
1. اشترِ نطاقاً (مثل `fuelpro-ye.com`) من مسجّل نطاقات: Cloudflare أو Namecheap أو Porkbun، أو من لوحة Contabo نفسها.
2. في إعدادات DNS للنطاق أضف سجلاً: النوع `A` · الاسم `@` · القيمة IP السيرفر. وأضف `www` بنفس الطريقة إن أردته. في Cloudflare اختر «DNS only» (سحابة رمادية).
3. على السيرفر:
   ```
   sudo bash /opt/fuelpro/deploy/vps/domain.sh fuelpro-ye.com
   ```
   ابتداءً من التحديث التالي يصبح الأمر `sudo fuelpro-domain fuelpro-ye.com`.
   - يتأكد أولاً أن النطاق يشير إلى السيرفر. إن لم يكن كذلك لا يغيّر شيئاً، ويشرح ما ينقص.
   - ثم يصدر الشهادة ويغيّر العنوان.
   - العنوان القديم يبقى يعمل ويحوّل إلى الجديد.
   - بعد النقل يسجّل المستخدمون الدخول مرة واحدة على العنوان الجديد.

## 2د) مستخدم تجريبي بلا بيانات
منشأة منفصلة فارغة لها مالكها الخاص، ولا ترى شيئاً من بيانات المحطة. يعمل حتى مع إغلاق التسجيل:
```
sudo -u fuelpro node /opt/fuelpro/scripts/new-org.js --db /var/lib/fuelpro/fuelpro.db --email demo@example.com
```
يطبع البريد وكلمة مرور عشوائية مرة واحدة. خيارات أخرى: `--org` و`--name` و`--station` و`--currency` و`--tz`.

## 3) التحديث
بعد دمج أي تعديل في `main`:
```
sudo fuelpro-update
```
يعمل بالترتيب: نسخة احتياطية `pre-update` ← جلب الكود ← تشغيل كل الاختبارات على الكود الجديد ← إعادة التشغيل ← فحص الصحة ← فحص الدفاتر ← محرك PDF الاختياري (3ب). إذا فشلت الاختبارات أو فحص الصحة يرجع تلقائياً إلى الكود السابق.

**بعد تحديث 0.62.0، مرة واحدة — حد حجم الطلب في Caddy:** كان ملف Caddy يحدّ كل طلب بـ2 ميغابايت، بينما يقبل البرنامج حتى 30 ميغابايت على أربعة مسارات (إرسال PDF عبر واتساب أو تيليجرام حين يصنعه المتصفح بدل السيرفر)، فيردّ Caddy 413 قبل أن يرى البرنامج الطلب. الملف الجديد يعطي هذه المسارات الأربعة فقط 32 ميغابايت ويُبقي 2 ميغابايت لكل ما عداها. التحديث لا يعيد كتابة ملف Caddy (فيه النطاق والبريد والتحويلات)، فإن كان ملفك قديماً كتب `fuelpro-update` سطراً يبدأ بـ«!! Caddy's config is older…»، وعندها نفّذ مرة واحدة: `sudo fuelpro-domain <نطاقك الحالي نفسه>` — يعيد توليد الملف ويُبقي الشهادة والتحويلات القديمة (الاسم لم يتغير، فلا تتغير الكعكات)، ثم لن يظهر السطر مرة أخرى.

## 3ب) محرك ملفات PDF (اختياري، 0.57.0، ADR-53)
**لماذا:** زر «تيليجرام PDF» كان يرفع الملف كاملاً من الهاتف إلى الخادم؛ بشبكة جوال بطيئة (نحو 2 KB/s) أخذ 28 ثانية. الآن يرسل الهاتف وصفاً صغيراً للمستند (نحو 3 KB) والخادم يرسم الملف بنفسه: **نحو ثانيتين**.
**ما يحتاجه:** المكتبة `@napi-rs/canvas` (جاهزة بلا مترجم، نحو 35 MB، على الخادم فقط). تثبّتها وتفحصها `deploy/vps/engine.sh`:
- تنزّل النسخة المحددة في `package-lock.json` إلى مجلد مؤقت (بلا تشغيل أي سكربت من الحزمة)،
- ترسم بها مستنداً تجريبياً بمستخدم الخدمة `fuelpro`، ولا تعتمدها إلا إن نجح،
- ثم تضعها في `/opt/fuelpro/node_modules`. الخادم يلتقطها خلال دقيقة **بلا إعادة تشغيل**.
- لا تفشل بها `install.sh` ولا `fuelpro-update` أبداً: إن لم يتوفر الإنترنت أو لم تعمل على الجهاز، يبقى الزر يعمل بالطريقة القديمة (أبطأ) ولا يتغير شيء آخر.

**أول مرة بعد هذا الإصدار** (لأن أول `fuelpro-update` ما زال يشغّل سكربت التحديث القديم):
```
sudo fuelpro-update
sudo bash /opt/fuelpro/deploy/vps/engine.sh
```
أو شغّل `sudo fuelpro-update` مرتين. بعدها كل تحديث يفحص المحرك ويثبّته إن لزم تلقائياً.

| | |
|---|---|
| فحص حالته | `sudo bash /opt/fuelpro/deploy/vps/engine.sh` يطبع «PDF engine …: working» أو السبب |
| إيقافه دون حذفه | أضف `PDF_ENGINE=off` إلى `/etc/fuelpro/fuelpro.env` ثم `sudo systemctl restart fuelpro` (يرجع الزر إلى الطريقة القديمة؛ يذكر `engine.sh` أن المفتاح مفعّل) |
| حدّه | 6000 صف في المستند (نحو 170 صفحة، 0.57.1)؛ ما فوقها يصنعه الهاتف بالطريقة القديمة تلقائياً |
| ذاكرته | نحو 9 MB لكل صفحة أثناء الرسم، ومستند واحد في كل مرة |

## 4) النسخ الاحتياطي
- **على السيرفر:** نسخة كل يوم تلقائياً + نسخة قبل كل تحديث، في `/var/lib/fuelpro/backups/` (على نفس القرص، لا تكفي وحدها).
- **خارج السيرفر — Google Drive (مستحسن، 0.29):** نسخة مضغوطة كل ليلة (05:40 بتوقيت اليمن) إلى حسابك على Google. تُفعَّل مرة واحدة:
  1. **على اللابتوب** (ليس السيرفر): ثبّت rclone: افتح PowerShell واكتب `winget install Rclone.Rclone` (أو نزّله من rclone.org/downloads)، ثم أغلق PowerShell وافتحه من جديد.
  2. على اللابتوب شغّل:
     ```
     rclone authorize "drive" "eyJzY29wZSI6ImRyaXZlLmZpbGUifQ=="
     ```
     يفتح المتصفح: ادخل بحساب Google الذي تريد حفظ النسخ فيه واضغط «السماح» (إن ظهر تحذير «تطبيق غير موثّق» اختر «متقدم» ثم «المتابعة»). بعدها يطبع في PowerShell سطراً يبدأ بـ`{"access_token":...` — انسخه كاملاً.
  3. **على السيرفر** (SSH) شغّل `sudo fuelpro-update` أولاً، ثم:
     ```
     sudo fuelpro-offsite setup
     ```
     الصق السطر واضغط Enter. يرفع أول نسخة فوراً (هذا هو الاختبار) ثم يشغّل المؤقّت اليومي.
  4. افتح Google Drive: ستجد مجلد `FuelPro-backups` فيه الملف `fuelpro-…-offsite.db.gz`. وفي FuelPro: «الإعدادات ← النسخ الاحتياطي» يظهر سطر أخضر بوقت آخر نسخة.
  - صلاحية `drive.file`: البرنامج لا يرى من Drive إلا الملفات التي أنشأها هو. الرمز محفوظ في `/etc/fuelpro/rclone.conf` (قراءة root فقط).
  - يبقى على Drive آخر 45 يوماً + نسخة أول كل شهر للأبد. تغيير المجلد/المدة: `/etc/fuelpro/offsite.env` (`OFFSITE_FOLDER`, `OFFSITE_KEEP_DAYS`).
  - إن فشل الرفع أو توقف أكثر من 36 ساعة يظهر **تنبيه في الجرس** وسطر أحمر بالسبب. أوامر: `sudo fuelpro-offsite status | run | disable`، والسجل `journalctl -u fuelpro-offsite`.
  - **الاستعادة من Drive:** نزّل ملف `.db.gz` من Drive إلى الجهاز، ارفعه إلى `/var/lib/fuelpro/incoming/`، شغّل `gunzip` عليه ثم `sudo fuelpro-restore <الملف>.db`.
  - النسخة غير مشفّرة على Drive (حسابك الخاص). إن شاركت المجلد مع أحد أضف تشفير `rclone crypt` أولاً.
- **تنزيل نسخة إلى الجهاز:** في «الإعدادات ← النسخ الاحتياطي» زر **«تنزيل نسخة جديدة إلى جهازي»**: ينشئ نسخة متسقة ويحفظها في تنزيلات الهاتف أو الحاسوب. الملف فيه بيانات المحطة وكلمات المرور المشفّرة، فاحفظه في مكان آمن.
- **على اللابتوب (اختياري):** `deploy\vps\laptop-pull-backups.ps1 -Server ubuntu@<IP>` ينسخ أحدث نسخة إلى `%USERPROFILE%\FuelPro-VPS-backups`.
- احتفظ بقيمة `APP_SECRET` (في `/etc/fuelpro/fuelpro.env`) مع النسخ في مكان آمن: بدونها لا يمكن قراءة أسرار الدخول الثنائي.

## 5) أوامر مفيدة
| | |
|---|---|
| السجل المباشر | `journalctl -u fuelpro -f` |
| سجل الطلبات (0.62.0) | `journalctl -u fuelpro -o cat` — سطر JSON واحد لكل كتابة أو فشل أو ردّ أبطأ من `SLOW_MS` (الافتراضي 1000 ملّي ثانية). رقم الطلب في الترويسة `X-Request-Id` لكل ردّ، ويظهر أيضاً بين قوسين في رسالة الخطأ على الشاشة حين يكون الخطأ 500 أو رفض قاعدة بيانات (409): `journalctl -u fuelpro -o cat \| grep <الرقم>`. في `fuelpro.env`: `REQUEST_LOG=all` يسجل القراءات أيضاً، `REQUEST_LOG=off` يوقفه. لا يُكتب جسم طلب ولا اسم ولا مبلغ ولا كلمة سر |
| كلفة الحفظ على قرص السيرفر | `sudo -u fuelpro node /opt/fuelpro/scripts/bench-sync.js --dir /var/lib/fuelpro` — يقيس زمن حفظ مستند بـ`FULL` (الافتراضي منذ 0.62.0: كل حفظ ردّ عليه البرنامج يبقى بعد انقطاع الكهرباء) و`NORMAL`، في مجلد مؤقت يحذفه ولا يفتح `fuelpro.db`. إن كانت الكلفة عشرات الملّي ثانية فأضف `DB_SYNC=normal` إلى `fuelpro.env` (أسرع، لكن قد تضيع آخر المستندات المحفوظة عند انقطاع مفاجئ) |
| إعادة التشغيل | `sudo systemctl restart fuelpro` |
| الإعدادات (البريد SMTP، التسجيل) | `sudo nano /etc/fuelpro/fuelpro.env` ثم إعادة التشغيل |
| فحص الدفاتر | `sudo -u fuelpro node /opt/fuelpro/scripts/check-books.js /var/lib/fuelpro/fuelpro.db` |
| فحص شامل من اللابتوب | `node scripts/smoke-online.js https://fuel.example.com <email> <password>` |
| رابط استعادة كلمة المرور بدون SMTP | يظهر في `journalctl -u fuelpro` |
| **الموقع لا يفتح من الخارج والبرنامج يعمل** (`curl -s http://127.0.0.1:3000/healthz` يعطي `{"ok":true}`) | Caddy متوقف: `sudo systemctl status caddy --no-pager`. إن قال `address already in use` فبرنامج آخر أخذ المنفذ 80 بعد إعادة التشغيل: `sudo ss -ltnp \| grep -E ':(80\|443) '` ثم أوقفه وحده، مثلاً `sudo systemctl disable --now nginx`، ثم `sudo systemctl restart caddy`. `sudo fuelpro-update` يفحص هذا الآن أيضاً (حدث 2026-11-27، KI-25). |

## الأمان
- البرنامج غير مكشوف مباشرة: Caddy فقط على 80 و443، والبرنامج على `127.0.0.1`.
- Caddy يحذف رأس `CF-Connecting-IP` القادم من الزائر، ويضع عنوانه الحقيقي في `X-Forwarded-For`، فلا يمكن تزوير العنوان للتحايل على قفل تسجيل الدخول.
- ملفات الكود للقراءة فقط بالنسبة للخدمة، ومفتاح GitHub للقراءة فقط.
- **مستحسن:** الدخول إلى SSH بمفتاح بدل كلمة المرور (`PasswordAuthentication no`)، وتفعيل الدخول الثنائي (2FA) لحساب المالك داخل FuelPro.

## ما تم التحقق منه هنا (2026-11-24)
- **تجربة تشغيل للسكربتات في حاوية Ubuntu 24.04** مع بدائل لـ`systemctl` و`ufw` و`caddy` و`apt`:
  - التثبيت: المستخدم والمجلدات والصلاحيات، ونسخ الكود، وملف الإعدادات، وملف Caddy، وتشغيل الخدمة وفحص الصحة.
  - النقل: الفحص قبل الاستبدال، والاحتفاظ بالقاعدة السابقة، وتعيين `APP_SECRET` ثم حذف ملفه، وإغلاق التسجيل بعد النقل.
  - التحديث: اختبارات ثم إعادة تشغيل، والرجوع عند الفشل.
- **فحص شامل** (`smoke-online.js`، 14/14) بنفس إعدادات السيرفر.
- **لم يُجرَّب هنا:** systemd الحقيقي، وإصدار شهادة Let's Encrypt (يحتاج نطاقاً حقيقياً)، والجدار الناري الحقيقي. هذه تتحقق عند أول تشغيل على سيرفرك.
- **0.62.0 — حد حجم الطلب في Caddy (2026-12-07):** شُغّل Caddy حقيقي (2.11.2 ثم 2.8.4 من إصدارات GitHub الرسمية بعد فحص بصمة SHA-512) أمام خادم صدى بسيط بقالب `deploy/vps/Caddyfile` نفسه (`caddy validate` ثم تشغيل فعلي). قبل التعديل: رُفض بـ413 طلب 3 ميغابايت إلى `tg/document` و`wa/render` و`tg/render`. بعده: مرّ 3 و31 ميغابايت على المسارات الأربعة، ورُفض 33 ميغابايت، ورُفض كل طلب فوق 2 ميغابايت إلى أي مسار آخر (`expenses` و`tg/settings` و`tg/document/x`). وسطر التنبيه في `update.sh` جُرّب بملفات بديلة تحت `set -euo pipefail` (فكشفت التجربة أنه كان سيوقف التحديث لو غاب ملف البيئة؛ أُصلح). **لم يُفحص:** `/etc/caddy/Caddyfile` الحي على سيرفرك.

