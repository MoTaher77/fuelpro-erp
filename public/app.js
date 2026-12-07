'use strict';
/* FuelPro web client. Plain JS, no build step.
 * Server stores money as integer minor units and volume as integer millilitres.
 * This file only converts for display / input, using exact decimal parsing (no floats for money). */
/* Number and date formatters are costly to create (tens of microseconds each, more on a phone) and used to be created for
   every amount on screen: a 12,000-line ledger made 36,000 of them. One formatter per locale + options, created once and reused.
   Same constructor, same arguments, so the text shown is exactly the same (and a bad locale still throws, for the callers' try/catch). */
window.FPFMT = (function () {
  var cache = new Map();
  function get(C, tag) { return function (locale, opts) { var k = tag + String(locale) + '|' + (opts ? JSON.stringify(opts) : ''); var f = cache.get(k); if (!f) { f = new C(locale, opts); cache.set(k, f); } return f; }; }
  return { nf: get(Intl.NumberFormat, 'n:'), dt: get(Intl.DateTimeFormat, 'd:') };
})();
(function () {
  /* ---------- translations: [ar, en, fr] ---------- */
  const D = {
    signIn: ['تسجيل الدخول', 'Sign in', 'Se connecter'], register: ['إنشاء حساب جديد', 'Create account', 'Créer un compte'], email: ['البريد الإلكتروني', 'Email', 'E-mail'],
    password: ['كلمة المرور (10 أحرف فأكثر)', 'Password (10+ characters)', 'Mot de passe (10 caractères min.)'], orgName: ['اسم الشركة', 'Company name', 'Nom de la société'], yourName: ['اسمك', 'Your name', 'Votre nom'],
    stationName: ['اسم المحطة', 'Station name', 'Nom de la station'], currency: ['العملة', 'Currency', 'Devise'], timezone: ['المنطقة الزمنية', 'Time zone', 'Fuseau horaire'],
    haveAcct: ['لدي حساب', 'I have an account', "J'ai un compte"], noAcct: ['حساب جديد', 'New account', 'Nouveau compte'], signOut: ['خروج', 'Sign out', 'Déconnexion'],
    dash: ['الرئيسية', 'Dashboard', 'Accueil'], sales: ['المبيعات', 'Sales', 'Ventes'], stock: ['الخزانات والتوريد', 'Tanks & deliveries', 'Cuves et livraisons'], exp: ['المصروفات', 'Expenses', 'Dépenses'],
    cust: ['العملاء والآجل', 'Customers & credit', 'Clients et crédit'], rep: ['التقارير', 'Reports', 'Rapports'], setup: ['الإعداد', 'Setup', 'Réglages'], audit: ['سجل التدقيق', 'Audit log', "Journal d'audit"],
    salesToday: ['مبيعات اليوم', 'Sales today', 'Ventes du jour'], volToday: ['الكمية المباعة اليوم', 'Volume sold today', "Volume vendu aujourd'hui"], volSold: ['الكمية المباعة', 'Volume sold', 'Volume vendu'], expToday: ['مصروفات اليوم', 'Expenses today', 'Dépenses du jour'],
    recv: ['ديون العملاء (آجل)', 'Customer credit owed', 'Crédit clients dû'], tanks: ['الخزانات', 'Tanks', 'Cuves'], last7: ['آخر 7 أيام (بالآلاف)', 'Last 7 days (thousands)', '7 derniers jours (milliers)'],
    low: ['مخزون منخفض', 'Low stock', 'Stock bas'], daysLeft: ['يكفي نحو {n} يوم', 'About {n} days left', 'Environ {n} jours restants'], of: ['من', 'of', 'sur'],
    'fe.fix': ['لم يُحفظ: صحّح الخانة المعلّمة بالأحمر ثم احفظ مرة أخرى.', 'Not saved: correct the field marked in red, then save again.', 'Non enregistré : corrigez le champ en rouge, puis enregistrez.'], 'fe.num': ['أدخل رقماً صحيحاً، مثل 1500 أو 12.5', 'Enter a valid number, e.g. 1500 or 12.5', 'Saisissez un nombre valide, ex. 1500 ou 12,5'], 'fe.req': ['هذه الخانة مطلوبة', 'This field is required', 'Ce champ est obligatoire'],
    'bn.shift': ['الوردية', 'Shift', 'Poste'], 'bn.dash': ['الرئيسية', 'Home', 'Accueil'], 'bn.sales': ['المبيعات', 'Sales', 'Ventes'], newSale: ['تسجيل عملية بيع', 'Record a sale', 'Enregistrer une vente'], pump: ['المضخة', 'Pump', 'Pompe'], prevMeter: ['القراءة السابقة ({u})', 'Previous reading ({u})', 'Index précédent ({u})'],
    closeMeter: ['القراءة الحالية ({u})', 'Current reading ({u})', 'Index actuel ({u})'], qtyOr: ['أو الكمية ({u})', 'Or quantity ({u})', 'Ou quantité ({u})'],
    payType: ['طريقة الدفع', 'Payment', 'Paiement'], cash: ['نقدي', 'Cash', 'Comptant'], credit: ['آجل', 'Credit', 'Crédit'], customer: ['العميل', 'Customer', 'Client'],
    save: ['حفظ', 'Save', 'Enregistrer'], saved: ['تم الحفظ', 'Saved', 'Enregistré'], add: ['إضافة', 'Add', 'Ajouter'], day: ['اليوم', 'Day', 'Jour'], date: ['التاريخ', 'Date', 'Date'], time: ['الوقت', 'Time', 'Heure'],
    fuel: ['الوقود', 'Fuel', 'Carburant'], qty: ['الكمية', 'Quantity', 'Quantité'], price: ['السعر/{u}', 'Price/{u}', 'Prix/{u}'], total: ['الإجمالي', 'Total', 'Total'], vat: ['الضريبة', 'VAT', 'TVA'],
    void: ['إلغاء', 'Void', 'Annuler'], voided: ['ملغاة', 'Voided', 'Annulée'], reason: ['السبب (3 أحرف على الأقل)', 'Reason (at least 3 characters)', 'Motif (3 caractères min.)'], confirm: ['تأكيد', 'Confirm', 'Confirmer'], cancel: ['تراجع', 'Cancel', 'Annuler'],
    close: ['إغلاق', 'Close', 'Fermer'], delivery: ['استلام وقود (توريد)', 'Receive fuel (delivery)', 'Réception de carburant'], tank: ['الخزان', 'Tank', 'Cuve'], costU: ['التكلفة/{u} (قبل الضريبة)', 'Cost/{u} (excl. VAT)', 'Coût/{u} (HT)'],
    supplier: ['المورد', 'Supplier', 'Fournisseur'], dip: ['جرد بالقياس اليدوي', 'Manual stock count', 'Inventaire par jaugeage'], measured: ['الكمية المقاسة ({u})', 'Measured quantity ({u})', 'Quantité mesurée ({u})'],
    note: ['ملاحظة', 'Note', 'Note'], noteReq: ['ملاحظة (3 أحرف على الأقل)', 'Note (at least 3 characters)', 'Note (3 caractères min.)'], recentDel: ['آخر عمليات التوريد', 'Latest deliveries', 'Dernières livraisons'],
    name: ['الاسم', 'Name', 'Nom'], phone: ['الهاتف', 'Phone', 'Téléphone'], balance: ['الرصيد', 'Balance', 'Solde'], amount: ['المبلغ', 'Amount', 'Montant'], addCust: ['إضافة عميل', 'Add customer', 'Ajouter un client'],
    pay: ['تسجيل دفعة', 'Record payment', 'Enregistrer un paiement'], stmt: ['كشف الحساب', 'Statement', 'Relevé'], debit: ['عليه', 'Charged', 'Débit'], creditCol: ['له (دفعة)', 'Paid', 'Crédit'], desc: ['البيان', 'Description', 'Libellé'],
    saleRow: ['بيع آجل — {f} {q}', 'Credit sale — {f} {q}', 'Vente à crédit — {f} {q}'], payRow: ['دفعة', 'Payment', 'Paiement'], totalDue: ['إجمالي المستحق', 'Total due', 'Total dû'],
    from: ['من', 'From', 'Du'], to: ['إلى', 'To', 'Au'], run: ['عرض', 'Run', 'Afficher'], net: ['الصافي', 'Net', 'HT'], margin: ['هامش الربح التقديري', 'Estimated gross margin', 'Marge brute estimée'],
    expenses: ['المصروفات', 'Expenses', 'Dépenses'], profit: ['صافي الربح التقديري', 'Estimated net profit', 'Résultat net estimé'], vatH: ['ضريبة القيمة المضافة', 'Value added tax', 'TVA'],
    vatOut: ['ضريبة المبيعات (محصّلة)', 'Output VAT (collected)', 'TVA collectée'], vatIn: ['ضريبة المشتريات والمصروفات', 'Input VAT (purchases & expenses)', 'TVA déductible'], vatDue: ['المستحق للسداد', 'VAT payable', 'TVA à payer'],
    byFuel: ['حسب نوع الوقود', 'By fuel', 'Par carburant'], byDay: ['حسب اليوم', 'By day', 'Par jour'], exportH: ['تصدير (CSV)', 'Export (CSV)', 'Exporter (CSV)'], csvSales: ['المبيعات', 'Sales', 'Ventes'], csvExp: ['المصروفات', 'Expenses', 'Dépenses'],
    fuels: ['أنواع الوقود والأسعار', 'Fuels & prices', 'Carburants et prix'], capacity: ['السعة ({u})', 'Capacity ({u})', 'Capacité ({u})'], level: ['الرصيد ({u})', 'Stock ({u})', 'Stock ({u})'], meter: ['قراءة العداد ({u})', 'Meter reading ({u})', 'Index ({u})'],
    sellPrice: ['سعر البيع/{u}', 'Selling price/{u}', 'Prix de vente/{u}'], pumps: ['المضخات', 'Pumps', 'Pompes'], station: ['إعدادات المحطة', 'Station settings', 'Réglages de la station'],
    vatRate: ['نسبة الضريبة %', 'VAT rate %', 'Taux de TVA %'], vatIncl: ['أسعار الوقود شاملة الضريبة', 'Fuel prices include VAT', 'Prix TTC (taxe incluse)'], allowNeg: ['السماح بالبيع بأكثر من رصيد الخزان', 'Allow selling beyond tank stock', 'Autoriser la vente au-delà du stock'],
    fixMeter: ['تصحيح قراءة عداد (للاستبدال أو العطل)', 'Correct a meter reading (replacement/fault)', 'Corriger un index (remplacement/panne)'],
    users: ['المستخدمون', 'Users', 'Utilisateurs'], role: ['الدور', 'Role', 'Rôle'], manager: ['مدير', 'Manager', 'Gérant'], cashier: ['كاشير', 'Cashier', 'Caissier'], owner: ['مالك', 'Owner', 'Propriétaire'], disable: ['تعطيل', 'Disable', 'Désactiver'], enable: ['تفعيل', 'Enable', 'Activer'],
    category: ['البند', 'Category', 'Catégorie'], vatPart: ['منها ضريبة (اختياري)', 'Of which VAT (optional)', 'Dont TVA (facultatif)'], month: ['الشهر', 'Month', 'Mois'],
    'cat.salaries': ['رواتب العمال', 'Staff salaries', 'Salaires'], 'cat.power': ['كهرباء ووقود المولد', 'Electricity & generator fuel', 'Électricité et groupe électrogène'], 'cat.maint': ['صيانة', 'Maintenance', 'Maintenance'],
    'cat.transport': ['نقل', 'Transport', 'Transport'], 'cat.rent': ['إيجار', 'Rent', 'Loyer'], 'cat.fees': ['رسوم وضرائب', 'Fees & taxes', 'Frais et taxes'], 'cat.other': ['أخرى', 'Other', 'Autre'],
    prefs: ['التفضيلات', 'Preferences', 'Préférences'], lang: ['اللغة', 'Language', 'Langue'], unit: ['وحدة الحجم', 'Volume unit', 'Unité de volume'], cal: ['التقويم (للعرض)', 'Calendar (display)', 'Calendrier (affichage)'], nums: ['الأرقام', 'Numerals', 'Chiffres'],
    greg: ['ميلادي', 'Gregorian', 'Grégorien'], hijri: ['هجري (أم القرى)', 'Hijri (Umm al-Qura)', 'Hégirien (Oumm al-Qura)'], latn: ['غربية (0-9)', 'Western (0-9)', 'Occidentaux (0-9)'], arab: ['هندية (٠-٩)', 'Arabic-Indic (٠-٩)', 'Arabo-indiens (٠-٩)'],
    uL: ['لتر', 'L', 'L'], uGalUS: ['جالون أمريكي', 'US gal', 'gal US'], uGalUK: ['جالون بريطاني', 'UK gal', 'gal UK'], nL: ['لتر', 'Litre', 'Litre'], nGalUS: ['جالون أمريكي', 'US gallon', 'Gallon US'], nGalUK: ['جالون بريطاني', 'Imperial gallon', 'Gallon impérial'],
    forgot: ['نسيت كلمة المرور؟', 'Forgot password?', 'Mot de passe oublié ?'], forgotT: ['استعادة كلمة المرور', 'Reset your password', 'Réinitialiser le mot de passe'],
    forgotHelp: ['أدخل بريدك وسنرسل لك رابطاً لاختيار كلمة مرور جديدة. الرابط صالح 30 دقيقة.', 'Enter your email and we will send a link to choose a new password. The link is valid for 30 minutes.', 'Saisissez votre e-mail : nous vous enverrons un lien pour choisir un nouveau mot de passe. Il est valable 30 minutes.'],
    sendLink: ['أرسل الرابط', 'Send link', 'Envoyer le lien'], backToLogin: ['العودة لتسجيل الدخول', 'Back to sign in', 'Retour à la connexion'],
    linkSent: ['إذا كان البريد مسجلاً لدينا فستصلك رسالة خلال دقائق. تحقق من مجلد الرسائل غير المرغوبة أيضاً.', 'If this email is registered, a message will arrive within minutes. Check your spam folder too.', "Si cette adresse est enregistrée, un message arrivera d'ici quelques minutes. Vérifiez aussi les indésirables."],
    newPwT: ['اختر كلمة مرور جديدة', 'Choose a new password', 'Choisissez un nouveau mot de passe'], confirmPw: ['تأكيد كلمة المرور', 'Confirm password', 'Confirmer le mot de passe'], pwMismatch: ['كلمتا المرور غير متطابقتين', 'The passwords do not match', 'Les mots de passe ne correspondent pas'],
    pwResetDone: ['تم تغيير كلمة المرور. سجّل الدخول بها الآن.', 'Password changed. Sign in with it now.', 'Mot de passe modifié. Connectez-vous maintenant.'],
    code2fa: ['رمز التحقق', 'Verification code', 'Code de vérification'], code2faHelp: ['افتح تطبيق المصادقة وأدخل الرمز المكوّن من 6 أرقام، أو أحد رموز الاسترداد.', 'Open your authenticator app and enter the 6-digit code, or one of your recovery codes.', "Ouvrez votre application d'authentification et saisissez le code à 6 chiffres, ou un code de récupération."],
    tfa: ['التحقق بخطوتين', 'Two-step verification', 'Validation en deux étapes'], tfaOn: ['مفعّل', 'On', 'Activée'], tfaOff: ['غير مفعّل', 'Off', 'Désactivée'],
    tfaWhy: ['يحمي حسابك حتى لو سُرقت كلمة المرور: يُطلب رمز من هاتفك عند كل تسجيل دخول.', 'Protects your account even if your password is stolen: a code from your phone is required at each sign-in.', 'Protège votre compte même si le mot de passe est volé : un code de votre téléphone est demandé à chaque connexion.'],
    tfaStart: ['تفعيل التحقق بخطوتين', 'Turn on two-step verification', 'Activer la validation en deux étapes'], tfaStop: ['إيقاف التحقق بخطوتين', 'Turn off', 'Désactiver'],
    tfaScan: ['امسح الرمز بتطبيق مصادقة (Google Authenticator أو Microsoft Authenticator أو غيرهما)، أو أدخل المفتاح يدوياً، ثم اكتب الرمز الظاهر في التطبيق.', 'Scan the code with an authenticator app (Google Authenticator, Microsoft Authenticator, …) or type the key by hand, then enter the code the app shows.', "Scannez le code avec une application d'authentification (Google Authenticator, Microsoft Authenticator…) ou saisissez la clé à la main, puis entrez le code affiché."],
    tfaKey: ['المفتاح اليدوي', 'Manual key', 'Clé manuelle'], tfaConfirm: ['تأكيد وتفعيل', 'Confirm and turn on', 'Confirmer et activer'],
    tfaCodesT: ['رموز الاسترداد', 'Recovery codes', 'Codes de récupération'],
    tfaCodesHelp: ['احفظ هذه الرموز في مكان آمن خارج هاتفك. كل رمز يُستخدم مرة واحدة إذا فقدت الهاتف. لن تظهر مرة أخرى.', 'Keep these codes somewhere safe, away from your phone. Each one works once if you lose the phone. They will not be shown again.', "Conservez ces codes en lieu sûr, hors de votre téléphone. Chacun fonctionne une fois si vous perdez le téléphone. Ils ne seront plus affichés."],
    tfaLeft: ['رموز استرداد متبقية: {n}', 'Recovery codes left: {n}', 'Codes de récupération restants : {n}'], tfaNewCodes: ['رموز استرداد جديدة', 'New recovery codes', 'Nouveaux codes'],
    tfaNeed: ['أدخل كلمة المرور ورمز التحقق للمتابعة', 'Enter your password and a verification code to continue', 'Saisissez votre mot de passe et un code pour continuer'],
    copy: ['نسخ', 'Copy', 'Copier'], copied: ['تم النسخ', 'Copied', 'Copié'], done: ['تم', 'Done', 'Terminé'], reset2fa: ['إلغاء التحقق بخطوتين', 'Reset 2-step', 'Réinitialiser 2 étapes'],
    'err.TOTP_REQUIRED': ['أدخل رمز التحقق من تطبيق المصادقة', 'Enter the code from your authenticator app', "Saisissez le code de votre application d'authentification"],
    'err.BAD_TOTP': ['رمز التحقق غير صحيح أو مستخدم من قبل', 'The verification code is wrong or already used', 'Code incorrect ou déjà utilisé'],
    'err.RESET_INVALID': ['رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.', 'This reset link is invalid or has expired. Request a new one.', 'Ce lien est invalide ou a expiré. Demandez-en un nouveau.'],
    'au.user.2fa.on': ['تفعيل التحقق بخطوتين', '2-step verification on', 'Validation 2 étapes activée'], 'au.user.2fa.off': ['إيقاف التحقق بخطوتين', '2-step verification off', 'Validation 2 étapes désactivée'],
    'au.user.2fa.codes': ['رموز استرداد جديدة', 'New recovery codes', 'Nouveaux codes de récupération'], 'au.user.2fa.recovery_used': ['دخول برمز استرداد', 'Signed in with a recovery code', 'Connexion par code de récupération'],
    'au.user.reset.request': ['طلب استعادة كلمة المرور', 'Password reset requested', 'Réinitialisation demandée'], 'au.user.reset.done': ['استعادة كلمة المرور', 'Password reset', 'Mot de passe réinitialisé'],
    'au.user.2fa.support_reset': ['إلغاء التحقق بخطوتين (دعم فني)', '2-step reset by support', 'Validation 2 étapes réinitialisée (support)'],
    account: ['حسابي', 'My account', 'Mon compte'], curPw: ['كلمة المرور الحالية', 'Current password', 'Mot de passe actuel'], newPw: ['كلمة المرور الجديدة', 'New password', 'Nouveau mot de passe'], changePw: ['تغيير كلمة المرور', 'Change password', 'Changer le mot de passe'],
    noCostWarn: ['تنبيه: {n} عملية بيع بلا تكلفة شراء مسجلة، لذا هامش الربح غير موثوق. سجّل تكلفة الوقود في الإعداد أو سجّل توريداً.', 'Warning: {n} sales have no purchase cost recorded, so the margin is not reliable. Set the fuel cost in Setup or record a delivery.', "Attention : {n} ventes sans coût d'achat; la marge n'est pas fiable. Renseignez le coût dans Réglages ou enregistrez une livraison."],
    noData: ['لا توجد بيانات', 'No data', 'Aucune donnée'], addFirst: ['أضف الخزانات والمضخات من تبويب الإعداد', 'Add tanks and pumps in Setup', 'Ajoutez cuves et pompes dans Réglages'], none: ['لا يوجد', 'None', 'Aucun'],
    'err.METER_MISMATCH': ['تغيّرت قراءة العداد. حُدّثت الصفحة، أعد المحاولة.', 'The meter changed. The page was refreshed; try again.', "L'index a changé. La page a été actualisée; réessayez."],
    'err.INSUFFICIENT_STOCK': ['الكمية أكبر من رصيد الخزان. سجّل التوريد أو الجرد أولاً.', 'Quantity exceeds tank stock. Record the delivery or a stock count first.', "La quantité dépasse le stock. Enregistrez d'abord la livraison ou un inventaire."],
    'err.METER_NOT_INCREASING': ['القراءة الحالية يجب أن تكون أكبر من السابقة', 'The current reading must be greater than the previous one', "L'index actuel doit être supérieur au précédent"],
    'err.PRICE_NOT_SET': ['حدّد سعر الوقود أولاً من الإعداد', 'Set the fuel price in Setup first', "Définissez d'abord le prix du carburant"],
    'err.OVERPAYMENT': ['الدفعة أكبر من رصيد العميل', 'The payment is larger than the balance', 'Le paiement dépasse le solde'],
    'err.IDEMPOTENCY_KEY_CONFLICT': ['ربما حُفظت محاولة سابقة من هذا النموذج بمبلغ أو بيانات مختلفة — راجع القائمة ثم احفظ من جديد إن لزم', 'An earlier attempt of this form may already be saved with different details — check the list, then save again if needed', 'Une tentative précédente de ce formulaire est peut-être déjà enregistrée avec d’autres données — vérifiez la liste, puis enregistrez à nouveau si besoin'], 'err.EXCEEDS_CAPACITY': ['الكمية تتجاوز سعة الخزان', 'The delivery exceeds the tank capacity', 'La livraison dépasse la capacité'],
    'err.BAD_CREDENTIALS': ['البريد أو كلمة المرور غير صحيحة', 'Email or password is incorrect', 'E-mail ou mot de passe incorrect'], 'err.TOO_MANY_ATTEMPTS': ['محاولات كثيرة. حاول لاحقاً.', 'Too many attempts. Try again later.', 'Trop de tentatives. Réessayez plus tard.'],
    'err.BAD_NUMBER': ['رقم غير صالح (تحقق من الخانات العشرية)', 'Invalid number (check the decimals)', 'Nombre invalide (vérifiez les décimales)'], 'err.STOCK_ALREADY_SOLD': ['بيع جزء من هذه الكمية. استخدم الجرد للتصحيح.', 'Part of this delivery was sold. Use a stock count to correct.', 'Une partie a déjà été vendue. Utilisez un inventaire.'],
    'err.WEAK_PASSWORD': ['كلمة المرور ضعيفة (10 أحرف على الأقل)', 'Password too weak (10+ characters)', 'Mot de passe trop faible (10 caractères min.)'], 'err.EMAIL_TAKEN': ['هذا البريد مسجّل مسبقاً', 'This email is already registered', 'Cet e-mail est déjà enregistré'],
    'err.FUTURE_DATE': ['التاريخ لا يمكن أن يكون في المستقبل', 'The date cannot be in the future', 'La date ne peut pas être dans le futur'], 'err.NETWORK': ['تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.', 'Cannot reach the server. Check the connection and try again.', 'Serveur injoignable. Vérifiez la connexion.'], 'err.NETWORK_SAVE': ['انقطع الاتصال أثناء الحفظ. تحقق من القائمة أن العملية لم تُحفظ قبل أن تعيدها.', 'The connection dropped while saving. Check the list that it was not saved before trying again.', 'Connexion perdue pendant l’enregistrement : vérifiez avant de recommencer.'],
    'err.FORBIDDEN': ['ليست لديك صلاحية لهذا الإجراء', 'You do not have permission', "Vous n'avez pas la permission"], 'err.REGISTRATION_CLOSED': ['إنشاء حساب جديد مغلق على هذا الخادم. اطلب من مالك المنشأة إضافتك مستخدماً.', 'New accounts cannot be created on this server. Ask the owner to add you as a user.', 'La création de compte est fermée sur ce serveur.'],
    'err.UNAUTHENTICATED': ['انتهت الجلسة. سجّل الدخول من جديد.', 'Session expired. Please sign in again.', 'Session expirée. Reconnectez-vous.'],
    'au.sale.create': ['تسجيل بيع', 'Sale recorded', 'Vente enregistrée'], 'au.sales.void': ['إلغاء بيع', 'Sale voided', 'Vente annulée'], 'au.delivery.create': ['توريد', 'Delivery received', 'Livraison reçue'], 'au.deliveries.void': ['إلغاء توريد', 'Delivery voided', 'Livraison annulée'],
    'au.employee.create': ['إضافة موظف', 'Employee added', 'Employé ajouté'], 'au.employee.update': ['تعديل موظف', 'Employee updated', 'Employé modifié'], 'au.employee.advance': ['سلفة موظف', 'Employee advance', 'Avance au salarié'],
    'au.employee.salary_pay': ['صرف راتب', 'Salary paid', 'Salaire payé'], 'au.employee_moves.void': ['إلغاء سلفة أو صرف راتب', 'Advance or salary payment voided', 'Avance ou paiement annulé'], 'au.payroll.post': ['ترحيل مسير الرواتب', 'Payroll posted', 'Paie comptabilisée'], 'au.payroll_runs.void': ['إلغاء مسير رواتب', 'Payroll voided', 'Paie annulée'], 'au.payroll.carry': ['نقل حسابات الموظفين القديمة', 'Old employee accounts carried over', 'Reprise des comptes'], 'au.payroll.carry_undo': ['تراجع عن نقل حسابات الموظفين', 'Carry-over undone', 'Reprise annulée'],
    'au.voucher.receipt': ['سند قبض', 'Receipt voucher', 'Bon de recette'], 'au.voucher.payment': ['سند صرف', 'Payment voucher', 'Bon de dépense'], 'au.voucher.void': ['إلغاء سند', 'Voucher voided', 'Bon annulé'],
    'au.cash_moves.void': ['إلغاء حركة صندوق', 'Cash movement voided', 'Mouvement de caisse annulé'], 'au.supplier_payments.void': ['إلغاء سداد مورد', 'Supplier payment voided', 'Paiement fournisseur annulé'], 'au.supplier.update': ['تعديل مورد', 'Supplier updated', 'Fournisseur modifié'],
    'au.account.create': ['إضافة حساب', 'Account added', 'Compte ajouté'], 'au.account.update': ['تعديل حساب', 'Account updated', 'Compte modifié'], 'au.journal.delete': ['حذف مسودة قيد', 'Draft journal deleted', 'Brouillon supprimé'],
    'au.bankrec.create': ['بدء مطابقة بنكية', 'Bank reconciliation started', 'Rapprochement commencé'], 'au.bankrec.finalize': ['اعتماد مطابقة بنكية', 'Bank reconciliation finalised', 'Rapprochement validé'], 'au.bankrec.reopen': ['إعادة فتح مطابقة بنكية', 'Bank reconciliation reopened', 'Rapprochement rouvert'], 'au.bankrec.delete': ['حذف مسودة مطابقة', 'Draft reconciliation deleted', 'Brouillon de rapprochement supprimé'],
    'au.brand.update': ['تعديل الترويسة', 'Letterhead updated', 'En-tête modifié'], 'au.currency.save': ['حفظ عملة', 'Currency saved', 'Devise enregistrée'], 'au.currency.rate': ['سعر صرف', 'Exchange rate set', 'Taux de change saisi'], 'au.fx.revalue': ['إعادة تقييم العملات', 'FX revaluation', 'Réévaluation des devises'],
    'au.asset.depreciate': ['ترحيل الإهلاك', 'Depreciation posted', 'Amortissement comptabilisé'], 'au.year.close': ['إقفال السنة', 'Year closed', 'Exercice clôturé'], 'au.year.reopen': ['إعادة فتح السنة', 'Year reopened', 'Exercice rouvert'],
    'au.expense.create': ['مصروف', 'Expense recorded', 'Dépense enregistrée'], 'au.expenses.void': ['إلغاء مصروف', 'Expense voided', 'Dépense annulée'], 'au.payment.create': ['دفعة', 'Payment recorded', 'Paiement enregistré'], 'au.payments.void': ['إلغاء دفعة', 'Payment voided', 'Paiement annulé'],
    'au.tank.adjust': ['جرد خزان', 'Stock count', 'Inventaire'], 'au.pump.meter': ['تصحيح عداد', 'Meter corrected', 'Index corrigé'], 'au.fuel.price': ['تغيير سعر', 'Price changed', 'Prix modifié'], 'au.station.update': ['تعديل إعدادات المحطة', 'Station settings changed', 'Réglages modifiés'],
    'au.user.create': ['إضافة مستخدم', 'User added', 'Utilisateur ajouté'], 'au.user.update': ['تعديل مستخدم', 'User updated', 'Utilisateur modifié'], 'au.user.signout': ['إخراج مستخدم من كل الأجهزة', 'User signed out everywhere', 'Utilisateur déconnecté partout'], 'au.user.password': ['تغيير كلمة مرور', 'Password changed', 'Mot de passe changé'],
    'au.tank.create': ['إضافة خزان', 'Tank added', 'Cuve ajoutée'], 'au.pump.create': ['إضافة مضخة', 'Pump added', 'Pompe ajoutée'], 'au.fuel.create': ['إضافة وقود', 'Fuel added', 'Carburant ajouté'], 'au.customer.create': ['إضافة عميل', 'Customer added', 'Client ajouté'],
    'au.station.create': ['إضافة محطة', 'Station added', 'Station ajoutée'], 'au.org.register': ['إنشاء الحساب', 'Account created', 'Compte créé'],
    crumbs: ['مسار التنقل', 'Breadcrumb', 'Fil d’Ariane'], kb: ['اختصارات لوحة المفاتيح', 'Keyboard shortcuts', 'Raccourcis clavier'], kbKey: ['المفتاح', 'Key', 'Touche'], kbDoes: ['ما يفعله', 'What it does', 'Action'],
    kbSave: ['حفظ النموذج الذي تكتب فيه', 'Save the form you are typing in', 'Enregistrer le formulaire en cours'], kbPrint: ['طباعة المستند أو الشاشة', 'Print the document or the screen', 'Imprimer le document ou l’écran'],
    kbClose: ['إغلاق النافذة أو القائمة', 'Close the dialog or the menu', 'Fermer la fenêtre ou le menu'], kbSearch: ['الانتقال إلى البحث', 'Go to the search box', 'Aller à la recherche'],
    kbNew: ['إدخال جديد: أول حقل في النموذج', 'New entry: the first field of the form', 'Nouvelle saisie : premier champ du formulaire'], kbNext: ['الحقل التالي (في آخر حقل: حفظ)', 'Next field (on the last one: save)', 'Champ suivant (au dernier : enregistrer)'],
    /* 0.63 UX pass: quick jump, skip link, connection strip, empty states, the dashboard's cash / credit split */
    skipMain: ['تخطَّ إلى المحتوى', 'Skip to content', 'Aller au contenu'], jump: ['الانتقال السريع', 'Quick jump', 'Accès rapide'], bnJump: ['بحث', 'Search', 'Chercher'],
    jumpPh: ['اكتب اسم شاشة أو عميل أو مورد', 'Type a screen, a customer or a supplier', 'Tapez un écran, un client ou un fournisseur'],
    jumpActs: ['إدخال جديد', 'New entry', 'Nouvelle saisie'], jumpScreens: ['الشاشات', 'Screens', 'Écrans'], jumpCust: ['كشف حساب عميل', 'Customer statement', 'Relevé client'], jumpSupp: ['كشف حساب مورد', 'Supplier statement', 'Relevé fournisseur'],
    jumpNone: ['لا شيء يطابق ما كتبت. جرّب جزءاً من الاسم أو رقم الحساب.', 'Nothing matches what you typed. Try part of the name or the account number.', 'Rien ne correspond à votre saisie. Essayez une partie du nom ou le numéro de compte.'],
    jumpCount: ['النتائج: {n}', 'Results: {n}', 'Résultats : {n}'], jumpMove: ['للتنقل', 'to move', 'pour naviguer'], jumpGo: ['للفتح', 'to open', 'pour ouvrir'], jumpEsc: ['للإغلاق', 'to close', 'pour fermer'],
    kbJump: ['الانتقال السريع إلى شاشة أو كشف حساب', 'Quick jump to a screen or a statement', 'Accès rapide à un écran ou un relevé'],
    offline: ['لا اتصال بالإنترنت. لا يمكن الحفظ حتى يعود الاتصال، وما كتبته يبقى في الشاشة.', 'You are offline. Nothing can be saved until the connection is back; what you typed stays on the screen.', 'Hors ligne. Rien ne peut être enregistré avant le retour de la connexion ; votre saisie reste à l’écran.'],
    online: ['عاد الاتصال. يمكنك الحفظ الآن.', 'Back online. You can save now.', 'Connexion rétablie. Vous pouvez enregistrer.'],
    cashToday: ['نقدي اليوم', 'Cash today', 'Comptant du jour'], creditToday: ['آجل اليوم', 'Credit today', 'Crédit du jour'],
    emptySales: ['لا مبيعات مسجّلة في هذا اليوم', 'No sales recorded on this day', 'Aucune vente enregistrée ce jour'],
    emptySalesHint: ['سجّل أول عملية من النموذج أعلاه، أو اختر يوماً آخر.', 'Record the first sale with the form above, or pick another day.', 'Saisissez la première vente avec le formulaire ci-dessus, ou choisissez un autre jour.'],
    toSaleForm: ['إلى نموذج البيع', 'Go to the sale form', 'Aller au formulaire de vente'],
    emptyVch: ['لا سندات في هذه الفترة', 'No vouchers in this period', 'Aucune pièce sur cette période'],
    emptyVchHint: ['وسّع الفترة أو غيّر النوع أو الصندوق، أو أنشئ سنداً جديداً.', 'Widen the period or change the type or the box, or create a voucher.', 'Élargissez la période ou changez le type ou la caisse, ou créez une pièce.'],
    emptyParties: ['لا حسابات هنا بعد', 'No accounts here yet', 'Aucun compte pour l’instant'], emptyPartiesHint: ['أضف أول حساب من النموذج أدناه.', 'Add the first one with the form below.', 'Ajoutez le premier avec le formulaire ci-dessous.'],
    kbHelp: ['هذه القائمة', 'This list', 'Cette liste'], unsavedQ: ['في هذه الشاشة بيانات لم تُحفظ بعد. هل تتركها؟', 'This screen has entries that are not saved yet. Leave it?', 'Des saisies de cet écran ne sont pas enregistrées. Le quitter ?']
  };
  Object.assign(D, window.FP_I18N || {});
  const LANGS = ['ar', 'en', 'fr'], CATS = ['salaries', 'power', 'maint', 'transport', 'rent', 'fees', 'other'];
  const CURS = ['USD', 'EUR', 'GBP', 'SAR', 'AED', 'YER', 'KWD', 'QAR', 'OMR', 'BHD', 'JOD', 'IQD', 'EGP', 'SYP', 'LBP', 'SDG', 'LYD', 'TND', 'DZD', 'MAD', 'TRY', 'KES', 'NGN', 'GHS', 'ZAR', 'INR', 'PKR', 'IDR', 'MYR'];
  const UNITS = { L: { ml: 1000, k: 'uL', n: 'nL' }, galUS: { ml: 3785.411784, k: 'uGalUS', n: 'nGalUS' }, galUK: { ml: 4546.09, k: 'uGalUK', n: 'nGalUK' } };

  /* ---------- preferences (per browser) ---------- */
  const PALETTES = ['royal', 'emerald', 'bordeaux', 'onyx'];   // luxury colour sets (app.css, data-palette)
  const P = (() => {
    let o = {}; try { o = JSON.parse(localStorage.getItem('prefs') || '{}'); } catch {}
    const nav = (navigator.language || 'en').slice(0, 2);
    return { lang: LANGS.includes(o.lang) ? o.lang : (LANGS.includes(nav) ? nav : 'en'), unit: UNITS[o.unit] ? o.unit : 'L', cal: o.cal === 'islamic-umalqura' ? o.cal : 'gregory', nums: o.nums === 'arab' ? 'arab' : 'latn', theme: ['light', 'dark'].includes(o.theme) ? o.theme : 'system', palette: PALETTES.includes(o.palette) && (o.palette !== 'royal' || o.pal43) ? o.palette : 'emerald', pal43: true };   // 0.43 (ADR-43): emerald & gold is the house look; «royal», the old default, moves to it once — a palette chosen after that stays
  })();
  const savePrefs = () => { try { localStorage.setItem('prefs', JSON.stringify(P)); } catch {} };
  const li = () => LANGS.indexOf(P.lang);
  const T = (k, v) => { const e = D[k]; let s = e ? (e[li()] || e[1]) : k; if (v) for (const x in v) s = s.replace('{' + x + '}', v[x]); return s; };
  const U = () => UNITS[P.unit];
  const uLbl = () => T(U().k);

  /* ---------- exact decimal <-> integers ---------- */
  function parseDec(str, scale) {
    let s = String(str == null ? '' : str).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٬\s  ]/g, '').replace('٫', '.');
    if (s.includes(',') && !s.includes('.')) s = /^\d{1,3}(,\d{3})+$/.test(s) && P.lang !== 'fr' ? s.replace(/,/g, '') : s.replace(',', '.'); else s = s.replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const [i, f = ''] = s.split('.'); if (f.length > scale) return null;
    const n = BigInt(i + f.padEnd(scale, '0'));
    return n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : null;
  }
  const S = { user: null, stations: [], sid: null, st: null, tab: 'dash', fuels: [], tanks: [], pumps: [], customers: [], salesDate: null, expMonth: null, stmt: null };
  const dec = () => S.st.cur_dec;
  const base = () => P.lang;
  const nfmt = (max) => FPFMT.nf(base() + '-u-nu-' + P.nums, { maximumFractionDigits: max });
  const ddec = () => (S.st.disp_dec ?? S.st.cur_dec);   // digits shown (amounts may be stored more precisely)
  /* amounts are shown as plain figures (the currency is in the column head / the station's base currency), like a printed ledger */
  const money = (v) => { const d = dec(), dd = Math.min(ddec(), d); try { return FPFMT.nf(base() + '-u-nu-' + P.nums, { minimumFractionDigits: dd, maximumFractionDigits: dd }).format(v / Math.pow(10, d)); } catch { return String(v / Math.pow(10, d)); } };
  const volNum = (ml, max = 2) => FPFMT.nf(base() + '-u-nu-' + P.nums, { minimumFractionDigits: max, maximumFractionDigits: max }).format(ml / U().ml);   // fixed decimals: figures line up
  const vol = (ml, max = 2) => volNum(ml, max) + ' ' + uLbl();
  const volMl = (str) => { const n = parseDec(str, 3); return n == null ? null : Math.round(n * U().ml / 1000); };           // thousandths of the display unit -> ml
  const priceE4 = (str) => { const n = parseDec(str, dec() + 4); return n == null ? null : Math.round(n * 1000 / U().ml); };       // per display unit -> per litre
  const priceShow = (e4) => nfmt(Math.min(ddec(), dec()) + 2).format(e4 * (U().ml / 1000) / Math.pow(10, dec() + 4));
  const priceInput = (e4) => (e4 * (U().ml / 1000) / Math.pow(10, dec() + 4)).toFixed(dec() + 2).replace(/0+$/, '').replace(/\.$/, '');
  const dtf = (o) => { try { return FPFMT.dt(base() + '-u-ca-' + P.cal + '-nu-' + P.nums, { timeZone: 'UTC', ...o }); } catch { return FPFMT.dt('en', { timeZone: 'UTC', ...o }); } };
  const fdate = (d) => dtf({ day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d + 'T12:00:00Z'));
  const fdt = (utc) => { try { return FPFMT.dt(base() + '-u-ca-' + P.cal + '-nu-' + P.nums, { timeZone: S.st.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(utc.replace(' ', 'T') + 'Z')); } catch { return utc; } };
  const ftime = (utc) => { try { return FPFMT.dt(base() + '-u-nu-' + P.nums, { timeZone: S.st.timezone, hour: '2-digit', minute: '2-digit' }).format(new Date(utc.replace(' ', 'T') + 'Z')); } catch { return utc; } };
  const todayIso = () => FPFMT.dt('en-CA', { timeZone: S.st.timezone }).format(new Date());

  /* ---------- tiny DOM helpers ---------- */
  /* the DOM writes «null» / «false» as text when either is appended; screens build optional parts as `cond && node`, so drop them */
  for (const proto of [Element.prototype, DocumentFragment.prototype]) for (const m of ['append', 'prepend', 'replaceChildren']) {
    const orig = proto[m]; if (typeof orig === 'function') proto[m] = function (...a) { return orig.apply(this, a.filter(x => x != null && x !== false)); };
  }
  for (const m of ['before', 'after', 'replaceWith']) { const orig = Element.prototype[m]; if (typeof orig === 'function') Element.prototype[m] = function (...a) { return orig.apply(this, a.filter(x => x != null && x !== false)); }; }
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    /* style through the CSSOM: the page's Content-Security-Policy (style-src 'self') blocks style="" attributes, so those were silently dropped */
    for (const k in (attrs || {})) { const v = attrs[k]; if (k === 'class') e.className = v; else if (k === 'style') { if (v) e.style.cssText = v; } else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  let fieldSeq = 0;   // a box without an id still gets one, so its label is tied to it (screen readers, tapping the label)
  const field = (label, input) => { if (input && input.tagName && !input.id) input.id = 'fld-' + (++fieldSeq); return h('div', null, h('label', { for: input.id }, label), input); };
  const sel = (id, opts, cur) => h('select', { id }, opts.map(([v, l]) => h('option', { value: v, selected: String(v) === String(cur) }, l)));
  /* 0.63: the toast comes and goes (hidden is display:none), so a screen reader never heard «saved». One polite live region stays in
     the page and repeats each toast's words; it is emptied first, so the same words twice are said twice. */
  const announce = (msg) => {
    let r = document.getElementById('sr-live');
    if (!r) { r = h('div', { id: 'sr-live', class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }); document.body.append(r); }
    r.textContent = ''; clearTimeout(announce.t); announce.t = setTimeout(() => { r.textContent = msg; }, 80);
  };
  const toast = (m, kind) => { const t = document.getElementById('toast'); t.replaceChildren(h('span', { class: kind || '' }, m)); t.hidden = false; announce(t.textContent.trim()); clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 4500); };
  /* 0.63: an empty list says what is missing and what to do next (the next step as a button), instead of a bare «no data» */
  const empty = (title, hint, ...actions) => { const acts = actions.flat().filter(Boolean);
    return h('div', { class: 'empty' }, h('span', { class: 'empty-ic', 'aria-hidden': 'true' }, icon('inbox', 28)), h('p', { class: 'empty-t' }, title), hint ? h('p', { class: 'empty-h' }, hint) : null,
      acts.length ? h('div', { class: 'row' }, acts) : null); };
  /* an empty table says so inside its frame, instead of a lone header row */
  const table = (heads, rows) => h('div', { class: 'tw' }, h('table', null, h('thead', null, h('tr', null, heads.map(x => h('th', null, x)))),
    h('tbody', null, rows.length ? rows.map(r => h('tr', null, r.map(c => h('td', null, c)))) : h('tr', { class: 'empty-row' }, h('td', { colspan: heads.length, class: 'muted' }, T('noData'))))));
  const stat = (k, v) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v));
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* numbers roll up to their value (integers in minor units / ml, so no float drift in what is finally shown) */
  /* big figures count up from 0 the first time a screen opens in a session (600 ms), afterwards they simply show (public/motion.css) */
  const countedTabs = new Set(); let countNow = false;
  function countUp(el, to, fmt, ms = 600) {
    if (calm() || !to || !countNow) { el.textContent = fmt(to); return el; }
    const t0 = performance.now(); el.textContent = fmt(0);
    const step = (t) => { const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(p < 1 ? Math.round(to * e) : to); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step); return el;
  }
  const statN = (k, n, fmt) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), countUp(h('div', { class: 'v' }), n, fmt));
  const sec = (title, ...c) => h('section', { class: 'card' }, title && h('h2', null, title), ...c);

  /* ---------- API ---------- */
  /* A phone that wakes up, a Wi-Fi switch or a server restart drops the connection for a moment and fetch() fails with
     "Failed to fetch". Reads are retried quietly (3 times, ~4 s in all); a save is never re-sent by itself (it may have reached
     the server), the user gets a clear message instead. */
  const NET_RETRY = [400, 1200, 2500];
  const netError = (save) => { const err = new Error(T(save ? 'err.NETWORK_SAVE' : 'err.NETWORK')); err.code = 'NETWORK'; return err; };
  /* G-02: a paper invoice number already used for the customer comes back as DUPLICATE_PAPER_NO with the earlier sale's date;
     the user may save anyway, which sends the same request again with allow_duplicate_paper */
  async function paperCheck(send) {
    try { return await send(false); } catch (e) {
      if (e.code !== 'DUPLICATE_PAPER_NO') throw e;
      const d = e.details || {};
      if (!confirm(T('dupPaperQ', { n: d.paper_no || '', d: d.date ? fdate(d.date) : '' }))) return null;   // the user kept the form to correct it
      return send(true);
    }
  }
  /* The server's «are you sure?» answers (409), each confirmed once and sent again with its flag: a repeated paper number (G-02)
     and selling below the stock's average cost (G-19). send(flags) returns the request; null = the user kept the form. */
  const ASKS = {
    DUPLICATE_PAPER_NO: ['allow_duplicate_paper', (d) => T('dupPaperQ', { n: d.paper_no || '', d: d.date ? fdate(d.date) : '' })],
    BELOW_COST: ['allow_below_cost', (d) => d.cost_e4 !== undefined ? T('belowCostPriceQ', { c: priceInput(d.cost_e4), u: uLbl() }) : T('belowCostSaleQ', { a: money(d.net), c: money(d.cost) })]
  };
  async function askChecks(send) {
    const flags = {};
    for (;;) {
      try { return await send(flags); } catch (e) {
        const a = ASKS[e.code]; if (!a || flags[a[0]]) throw e;
        if (!confirm(a[1](e.details || {}))) return null;
        flags[a[0]] = true;
      }
    }
  }
  /* 0.62.0 (ADR-58): a document that costs money carries a key per «save», so pressing save again after a lost reply cannot post it twice:
     the server answers the second request with the first document (`duplicate: true`). The key is kept until the server confirms the save
     — or says the key belongs to a different request — and an error that created nothing keeps it (the same key is accepted again).
     Sales, readings and postings send their own `cid` as client_id; the paths below are the ones that had none. */
  const IDEM_RE = /\/stations\/\d+\/(payments|vouchers|expenses|deliveries|adjustments|cash-moves|transfers|supplier-payments|employee-moves|payroll)$/;
  const idemKeys = new Map();
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14));
  async function api(method, path, body) {
    const read = method === 'GET';
    let res, idem = null;
    if (method === 'POST' && body && typeof body === 'object' && body.client_id === undefined && IDEM_RE.test(path)) {
      idem = idemKeys.get(path); if (!idem) idemKeys.set(path, idem = newKey());
      body = { ...body, client_id: idem };
    }
    for (let i = 0; ; i++) {
      try { res = await fetch(path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
      catch { if (read && i < NET_RETRY.length) { await new Promise(r => setTimeout(r, NET_RETRY[i])); continue; } throw netError(!read); }
      if ([502, 503, 504].includes(res.status)) {   // the proxy answered but FuelPro is restarting (an update)
        if (read && i < NET_RETRY.length) { await new Promise(r => setTimeout(r, NET_RETRY[i])); continue; }
        throw netError(!read);
      }
      break;
    }
    const text = await res.text(); let json; try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
    if (idem && (res.ok || (json && json.error && json.error.code === 'IDEMPOTENCY_KEY_CONFLICT'))) idemKeys.delete(path);   // saved (or replayed), or the key is another request's: the next save gets a new one
    if (!res.ok) { const e = (json && json.error) || { code: 'ERR', message: res.statusText }; const err = new Error((D['err.' + e.code] ? T('err.' + e.code) : e.message) + (e.request_id ? ' [' + e.request_id + ']' : '')); err.code = e.code; err.details = e.details; err.request_id = e.request_id; throw err; }   // a 500 names its request id: one line in the server log
    return json;
  }
  const sp = (p) => `/api/stations/${S.sid}${p}`;
  /* A second tap on «save» while the first save is still on its way used to post the document twice (vouchers, payments, expenses
     have no client id like sales do). For submit and click events the same handler now ignores re-entry until the first call ends,
     and the buttons involved are greyed out meanwhile. Other events (a select's change, typing) are not held back. */
  const guard = (fn) => { let busy = false; return async (...a) => {
    const ev = a[0], hold = !!ev && (ev.type === 'submit' || ev.type === 'click');
    if (hold && busy) { if (ev.preventDefault) ev.preventDefault(); return; }
    const btns = hold ? (ev.type === 'submit' && ev.target && ev.target.querySelectorAll ? [...ev.target.querySelectorAll('button[type=submit], button:not([type])')] : ev.currentTarget && ev.currentTarget.tagName === 'BUTTON' ? [ev.currentTarget] : []).filter(b => !b.disabled) : [];
    if (hold) { busy = true; btns.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); }); }
    let ok = false; const place = hold ? placeOf(ev) : null;   // read now: the event's currentTarget is gone after the first await
    try { if (place) clearFormError(place); await fn(...a); ok = true; }
    catch (e) { if (e.code === 'UNAUTHENTICATED') { toast(e.message, 'err'); S.user = null; authScreen(); } else if (!(place && showFormError(place, btns[0], e))) toast(e.message, 'err'); }
    finally { if (hold) { busy = false; btns.forEach(b => { b.disabled = false; b.removeAttribute('aria-busy'); if (ok && b.isConnected) { b.classList.remove('saved'); void b.offsetWidth; b.classList.add('saved'); setTimeout(() => b.classList.remove('saved'), 1300); } }); } }
  }; };
  /* 0.30: errors are shown where they happened — under the field that is wrong, and in a box beside the button — instead of only a toast */
  const looksNumeric = (i) => /^(decimal|numeric)$/.test(i.getAttribute('inputmode') || '') || i.type === 'number';
  function fieldError(input, msg) {
    input.setAttribute('aria-invalid', 'true');
    const box = input.parentElement; if (!box) return;
    let fe = box.querySelector(':scope > .fe'); if (!fe) { fe = h('div', { class: 'fe', role: 'alert', id: (input.id || 'f' + Math.random().toString(36).slice(2, 8)) + '-err' }); input.after(fe); }
    fe.textContent = msg; input.setAttribute('aria-describedby', fe.id);
  }
  function clearField(input) { input.removeAttribute('aria-invalid'); const fe = input.parentElement && input.parentElement.querySelector(':scope > .fe'); if (fe) fe.remove(); }
  const placeOf = (ev) => { const t = ev && (ev.type === 'submit' ? ev.target : ev.currentTarget); return t && t.closest ? (t.tagName === 'FORM' ? t : t.closest('form, .modal .card, .card')) : null; };
  function clearFormError(box) { box.querySelectorAll(':scope .form-err').forEach(x => x.remove()); box.querySelectorAll('[aria-invalid=true]').forEach(clearField); }
  function showFormError(box, btn, e) {
    if (!box.isConnected) return false;
    const inputs = [...box.querySelectorAll('input, select, textarea')].filter(i => i.offsetParent !== null && !i.disabled && i.type !== 'hidden');
    let first = null;
    if (num.lastBad != null) for (const i of inputs) if (i.value === num.lastBad) { fieldError(i, e.message); first = first || i; }
    for (const i of inputs) if (i.required && !String(i.value).trim()) { fieldError(i, T('fe.req')); first = first || i; }
    for (const i of inputs) if (looksNumeric(i) && String(i.value).trim() && parseDec(i.value, 6) == null && i.getAttribute('aria-invalid') !== 'true') { fieldError(i, T('fe.num')); first = first || i; }
    num.lastBad = null;
    const msg = h('div', { class: 'form-err', role: 'alert' }, first ? T('fe.fix') : e.message);   // the exact reason is already under the field
    const row = btn && btn.closest && btn.closest('.row'); if (row && box.contains(row)) row.before(msg); else box.append(msg);
    if (first) first.focus({ preventScroll: false });
    return true;
  }
  /* a number box says at once when what was typed is not a number */
  document.addEventListener('change', (e) => { const i = e.target; if (!(i instanceof HTMLInputElement) || !looksNumeric(i)) return;
    if (String(i.value).trim() && parseDec(i.value, 6) == null) fieldError(i, T('fe.num')); else if (i.getAttribute('aria-invalid') === 'true') clearField(i); });
  document.addEventListener('input', (e) => { const i = e.target; if (i && i.getAttribute && i.getAttribute('aria-invalid') === 'true' && (!looksNumeric(i) || !String(i.value).trim() || parseDec(i.value, 6) != null)) clearField(i);
    const fe = i && i.closest && i.closest('form, .card'); if (fe) fe.querySelectorAll(':scope .form-err').forEach(x => x.remove()); });
  const cd = (...ps) => !!S.perms && (S.perms.includes('*') || ps.some(p => S.perms.includes(p)));   // server-provided permissions (the server enforces them again)
  const num = (v, fn, err = 'err.BAD_NUMBER') => { const r = fn(v); if (r == null) { num.lastBad = String(v); throw new Error(T(err)); } return r; };   // lastBad: the form error box marks that field

  async function loadBase() {
    const me = await api('GET', '/api/me'); S.user = me.user; S.stations = me.stations; S.perms = me.perms || []; S.waReady = !!me.wa;
    if (!S.sid || !S.stations.find(s => s.id === S.sid)) S.sid = S.stations[0] && S.stations[0].id;
    S.st = S.stations.find(s => s.id === S.sid);
    let brand;   // the letterhead (name, activity, logo) heads the menu as it heads the printed pages: fetched with the rest, so the menu never changes after it is drawn
    [S.fuels, S.tanks, S.pumps, S.customers, brand] = await Promise.all([api('GET', sp('/fuels')), api('GET', sp('/tanks')), api('GET', sp('/pumps')), api('GET', sp('/customers')), api('GET', '/api/brand').catch(() => null)]);
    if (brand) S.brand = brand;
    S.salesDate = S.salesDate || todayIso(); S.expMonth = S.expMonth || todayIso().slice(0, 7);
  }

  /* ---------- shell ---------- */
  const root = document.getElementById('root');
  function applyPrefs() {
    const r = document.documentElement; r.lang = P.lang; r.dir = P.lang === 'ar' ? 'rtl' : 'ltr';
    if (P.theme === 'system') delete r.dataset.theme; else r.dataset.theme = P.theme;
    r.dataset.palette = P.palette;
    const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = getComputedStyle(r).getPropertyValue('--side1').trim() || tc.content;
    savePrefs();
  }
  const isDark = () => P.theme === 'dark' || (P.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  function modal(title, body, { closable = true } = {}) {
    const m = h('div', { class: 'modal', onclick: (e) => { if (closable && e.target === m) m.remove(); } }, h('div', { class: 'card' }, h('h2', null, title), body, closable && h('div', { class: 'row' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => m.remove() }, T('closeBtn')))));
    if (!closable) m.dataset.lock = '1';
    document.body.append(m); return m;
  }
  function askReason(cb) {
    const input = h('input', { id: 'reasonIn', placeholder: T('reason') });
    const m = h('div', { class: 'modal' }, h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); if (input.value.trim().length < 3) return toast(T('reason')); m.remove(); cb(input.value.trim()); } },
      h('h2', null, T('void')), input, h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('confirm')), h('button', { class: 'btn ghost', type: 'button', onclick: () => m.remove() }, T('cancel')))));
    document.body.append(m); input.focus();
  }
  function prefsDialog() {
    const lang = sel('pLang', [['ar', 'العربية'], ['en', 'English'], ['fr', 'Français']], P.lang), unit = sel('pUnit', Object.entries(UNITS).map(([k, v]) => [k, T(v.n)]), P.unit),
      cal = sel('pCal', [['gregory', T('greg')], ['islamic-umalqura', T('hijri')]], P.cal), nums = sel('pNums', [['latn', T('latn')], ['arab', T('arab')]], P.nums), theme = sel('pTheme', [['system', T('thSystem')], ['light', T('thLight')], ['dark', T('thDark')]], P.theme);
    /* receipt printer (this device): roll width and the logo on/off — kept in this browser, the printer belongs to the device */
    const ls = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
    const rcpt = sel('pRcpt', [['80', T('rcpt80')], ['58', T('rcpt58')]], ls('fpReceiptW', '80')), rlogo = h('input', { type: 'checkbox', id: 'pRcptLogo', checked: ls('fpReceiptLogo', '0') === '1' });
    /* palette: preview live while choosing; Save keeps it, closing restores the previous one */
    let pal = P.palette; const was = P.palette;
    const sws = PALETTES.map(k => h('button', { type: 'button', class: 'swatch', 'aria-pressed': String(k === pal), onclick: () => { pal = k; document.documentElement.dataset.palette = k; sws.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.p === k))); } }, h('i', { class: k }), T('pal.' + k)));
    sws.forEach((b, i) => { b.dataset.p = PALETTES[i]; });
    const m = modal(T('prefs'), h('form', { onsubmit: (e) => { e.preventDefault(); try { localStorage.setItem('fpReceiptW', rcpt.value); localStorage.setItem('fpReceiptLogo', rlogo.checked ? '1' : '0'); } catch { /* private mode */ } P.lang = lang.value; P.unit = unit.value; P.cal = cal.value; P.nums = nums.value; P.theme = theme.value; P.palette = pal; applyPrefs(); m.remove(); S.user ? render() : authScreen(); } },
      h('div', null, h('label', null, T('palette')), h('div', { class: 'swatches' }, sws)),
      h('div', { class: 'grid', style: 'margin-top:14px' }, field(T('lang'), lang), field(T('unit'), unit), field(T('cal'), cal), field(T('nums'), nums), field(T('theme'), theme), field(T('rcptPaper'), rcpt), h('label', { class: 'chk', for: 'pRcptLogo' }, rlogo, ' ', T('rcptLogo'))), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save')))));
    const mo = new MutationObserver(() => { if (m.isConnected) return; mo.disconnect(); if (P.palette === was) document.documentElement.dataset.palette = P.palette; }); mo.observe(document.body, { childList: true });
  }
  const copyBtn = (text) => h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text); toast(T('copied')); } catch { toast(text); } } }, T('copy'));
  const otpInput = (id) => h('input', { id, class: 'otp', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 11, spellcheck: 'false' });
  function showCodes(codes) {
    const m = modal(T('tfaCodesT'), h('div', null, h('p', { class: 'note' }, T('tfaCodesHelp')), h('div', { class: 'codes' }, codes.map(c => h('div', { class: 'key' }, c))),
      h('div', { class: 'row' }, copyBtn(codes.join('\n')), h('button', { class: 'btn', type: 'button', onclick: () => { m.remove(); accountDialog(); } }, T('done')))), { closable: false });
  }
  async function tfaSetup(pw) {
    const r = await api('POST', '/api/auth/2fa/setup', { password: pw });
    const code = otpInput('tfaCode'); let qr; try { qr = QR.svg(r.uri, 220); } catch { qr = null; }
    const m = modal(T('tfaStart'), h('form', { onsubmit: guard(async (e) => { e.preventDefault(); const out = await api('POST', '/api/auth/2fa/enable', { code: code.value.trim() }); m.remove(); S.user.totp = true; showCodes(out.recovery_codes); }) },
      h('p', { class: 'hint' }, T('tfaScan')), qr && h('div', { class: 'qr' }, qr),
      h('label', null, T('tfaKey')), h('div', { class: 'row' }, h('div', { class: 'key' }, r.secret.replace(/(.{4})/g, '$1 ').trim()), copyBtn(r.secret)),
      field(T('code2fa'), code), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('tfaConfirm')))));
    code.focus();
  }
  async function accountDialog() {
    let me; try { me = (await api('GET', '/api/me')).user; S.user = { ...S.user, ...me }; } catch (e) { return toast(e.message); }
    const cur = h('input', { id: 'acCur', type: 'password', autocomplete: 'current-password' }), nw = h('input', { id: 'acNew', type: 'password', autocomplete: 'new-password' });
    const tp = h('input', { id: 'tfaPw', type: 'password', autocomplete: 'current-password' }), tc = otpInput('tfaOff');
    const tfa = me.totp
      ? h('form', { class: 'subsec', onsubmit: (e) => e.preventDefault() },
          h('h3', null, T('tfa'), ' ', h('span', { class: 'pill ok-pill' }, T('tfaOn'))), h('p', { class: 'hint' }, T('tfaLeft', { n: me.recovery_left })), h('p', { class: 'hint' }, T('tfaNeed')),
          h('div', { class: 'grid' }, field(T('password'), tp), field(T('code2fa'), tc)),
          h('div', { class: 'row' },
            h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => { const r = await api('POST', '/api/auth/2fa/recovery-codes', { password: tp.value, code: tc.value.trim() }); m.remove(); showCodes(r.recovery_codes); }) }, T('tfaNewCodes')),
            h('button', { class: 'btn ghost', type: 'button', onclick: guard(async () => { await api('POST', '/api/auth/2fa/disable', { password: tp.value, code: tc.value.trim() }); S.user.totp = false; m.remove(); toast(T('saved')); }) }, T('tfaStop'))))
      : h('form', { class: 'subsec', onsubmit: guard(async (e) => { e.preventDefault(); const pw = tp.value; await tfaSetup(pw); m.remove(); }) },
          h('h3', null, T('tfa'), ' ', h('span', { class: 'pill' }, T('tfaOff'))), h('p', { class: 'hint' }, T('tfaWhy')),
          field(T('password'), tp), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('tfaStart'))));
    const m = modal(T('account'), h('div', null,
      h('form', { onsubmit: guard(async (e) => { e.preventDefault(); await api('POST', '/api/auth/change-password', { current: cur.value, new: nw.value }); m.remove(); toast(T('saved')); }) },
        h('p', { class: 'hint' }, me.email), h('div', { class: 'grid' }, field(T('curPw'), cur), field(T('newPw'), nw)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('changePw')))),
      tfa));
  }
  const prefsBtn = () => h('button', { class: 'btn ghost sm', type: 'button', onclick: prefsDialog }, T('prefs'));

  function authScreen(mode = 'login', opts = {}) {
    applyPrefs(); const f = {}; const reg = mode === 'register';
    const shell = (...c) => root.replaceChildren(h('div', { class: 'authbg', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('div', { class: 'auth' }, h('div', { class: 'logo' }, h('div', { class: 'mark' }, icon('sales', 34)), h('h1', null, 'FuelPro'), h('p', null, T('tagline'))), ...c));
    const back = () => h('button', { class: 'linkbtn', type: 'button', onclick: () => authScreen() }, T('backToLogin'));
    if (mode === 'forgot') {
      const em = h('input', { id: 'fgEmail', type: 'email', autocomplete: 'username', value: opts.email || '' });
      const form = h('form', { class: 'card', onsubmit: guard(async (e) => {
        e.preventDefault(); await api('POST', '/api/auth/forgot', { email: em.value.trim(), lang: P.lang });
        form.replaceChildren(h('h2', null, T('forgotT')), h('p', { class: 'note' }, T('linkSent')), h('div', { class: 'row' }, back()));
      }) }, h('h2', null, T('forgotT')), h('p', { class: 'hint' }, T('forgotHelp')), field(T('email'), em), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('sendLink')), back()));
      shell(form); return em.focus();
    }
    if (mode === 'reset') {
      const a = h('input', { id: 'rsPw', type: 'password', autocomplete: 'new-password' }), b = h('input', { id: 'rsPw2', type: 'password', autocomplete: 'new-password' });
      const form = h('form', { class: 'card', onsubmit: guard(async (e) => {
        e.preventDefault(); if (a.value !== b.value) throw new Error(T('pwMismatch'));
        try { await api('POST', '/api/auth/reset', { token: opts.token, password: a.value }); }
        catch (err) { if (err.code === 'RESET_INVALID') { authScreen('forgot'); } throw err; }
        authScreen('login', { notice: T('pwResetDone') });
      }) }, h('h2', null, T('newPwT')), h('div', { class: 'grid' }, field(T('newPw'), a), field(T('confirmPw'), b)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save')), back()));
      shell(form); return a.focus();
    }
    const mk = (id, type = 'text', val = '') => (f[id] = h('input', { id, type, value: val, autocomplete: type === 'password' ? (reg ? 'new-password' : 'current-password') : type === 'email' ? 'username' : 'off' }));
    const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'UTC'; } })();
    let regBtn = null;
    /* a server with REGISTRATION=first|closed says so on /api/health: then «create an account» is not offered on the sign-in page */
    if (!reg) fetch('/api/health').then(r => r.json()).then(j => { if (j && j.register === false && regBtn) regBtn.remove(); }).catch(() => {});
    const codeBox = h('div', { hidden: true }, field(T('code2fa'), (f.code = otpInput('loginCode'))), h('p', { class: 'hint' }, T('code2faHelp')));
    const form = h('form', { class: 'card', onsubmit: guard(async (e) => {
      e.preventDefault();
      if (reg) await api('POST', '/api/auth/register', { org_name: f.org.value, name: f.nm.value, email: f.em.value, password: f.pw.value, station: { name: f.st.value || f.org.value, currency: f.cur.value, timezone: f.tz.value } });
      else {
        try { await api('POST', '/api/auth/login', { email: f.em.value, password: f.pw.value, ...(codeBox.hidden ? {} : { code: f.code.value.trim() }) }); }
        catch (err) { if (err.code === 'TOTP_REQUIRED') { codeBox.hidden = false; f.code.focus(); } if (err.code === 'BAD_TOTP') { f.code.value = ''; f.code.focus(); } throw err; }
      }
      await loadBase(); S.tab = 'dash'; render();
    }) }, h('h2', null, reg ? T('register') : T('signIn')), opts.notice && h('p', { class: 'note' }, opts.notice),
      h('div', { class: 'grid' }, reg && field(T('orgName'), mk('org')), reg && field(T('yourName'), mk('nm')), reg && field(T('stationName'), mk('st')), reg && field(T('currency'), (f.cur = sel('cur', CURS.map(c => [c, c]), 'USD'))), reg && field(T('timezone'), mk('tz', 'text', tz)), field(T('email'), mk('em', 'email')), field(T('password'), mk('pw', 'password'))),
      !reg && codeBox,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, reg ? T('register') : T('signIn')), (regBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => authScreen(reg ? 'login' : 'register') }, reg ? T('haveAcct') : T('noAcct'))), prefsBtn()),
      !reg && h('p', { class: 'hint' }, h('button', { class: 'linkbtn', type: 'button', onclick: () => authScreen('forgot', { email: f.em.value }) }, T('forgot'))));
    shell(form);
  }

  /* ---------- navigation ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const PATHS = {
    dash: 'M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z', sales: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M6 8h6M14 10h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V8l-3-3',
    shift: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', stock: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    inv: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3v12c0 1.7-3.1 3-7 3s-7-1.3-7-3zM5 6c0 1.7 3.1 3 7 3s7-1.3 7-3M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
    cust: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8', supp: 'M3 21V9l6 4V9l6 4V5h6v16zM7 17h2M13 17h2M17 17h2',
    exp: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4', acct: 'M4 4h11a3 3 0 0 1 3 3v14H7a3 3 0 0 1-3-3zM4 18a3 3 0 0 1 3-3h11M8 8h6',
    ana: 'M4 20V10M10 20V4M16 20v-7M22 20H2', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0', bank: 'M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18', fin: 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0zM8 21h8', rep: 'M3 3v18h18M7 15l4-4 3 3 5-6', vch: 'M4 5h16v14H4zM4 9h16M8 13h4M8 16h6M16 13h1', prc: 'M20 12l-8 8-9-9V3h8zM7.5 7.5h.01', cnt: 'M9 3h6v3H9zM6 5h12v16H6zM9 11l2 2 4-4M9 17h6', cur: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2', fa: 'M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6', sreg: 'M4 3h16v18l-3-2-2 2-3-2-3 2-2-2-3 2zM8 8h8M8 12h8M8 16h5', pur: 'M3 4h2l2.4 11h11l2-8H6.3M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z', stm: 'M7 3h10l4 4v14H7zM17 3v4h4M10 11h7M10 15h7M3 7v14h4', mtr: 'M12 21a9 9 0 1 1 9-9M12 12l4-4M7 12h1M12 7v1M17 17l3 3',
    setup: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
    users: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 16a4 4 0 0 1 8 0', audit: 'M9 6h12M9 12h12M9 18h12M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
    day: 'M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h3M8 16h6', col: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', box: 'M3 7h18v12H3zM3 11h18M7 15h3M16 4l-4 3-4-3', jbook: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6', yc: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2', close: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4', revrep: 'M10 4a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM15 15l5 5M7 10h6',
    mread: 'M4 18a8 8 0 1 1 16 0M12 18l4-6M8 14h.01M7 10h.01M12 8h.01M17 10h.01', mpost: 'M6 3h9l4 4v14H6zM14 3v5h5M9 14l2 2 4-4',
    emp: 'M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8', menu: 'M3 6h18M3 12h18M3 18h18', chev: 'M6 9l6 6 6-6', xls: 'M4 4h16v16H4zM4 9h16M9 9v11M8 13l3 4M11 13l-3 4', theme: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z', out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3', offline: 'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.7M19 13a10 10 0 0 0-2-1.5M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8a15 15 0 0 0-11.3-3.8M12 20h.01',
    inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z'
  };
  const icon = (k, size = 20) => { const v = document.createElementNS(NS, 'svg'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('width', size); v.setAttribute('height', size); v.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', PATHS[k] || PATHS.menu); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.8'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); v.append(p); return v; };
  /* Who may open each screen (the server checks again). */
  const SCREEN_PERMS = {
    dash: ['read'], ana: ['report.read'], sales: ['sale.create'], mread: ['sale.create', 'read'], mpost: ['sale.create', 'read'], shift: ['shift.open', 'shift.approve'],
    day: ['report.read'], sreg: ['report.read'], mtr: ['report.read'], inv: ['read'], stock: ['delivery.create', 'adjust.create', 'report.read'], pur: ['report.read'],
    cnt: ['report.read'], prc: ['read'], cust: ['read'], col: ['report.read'], supp: ['supplier.manage', 'supplier.pay', 'report.read'], emp: ['payroll.manage', 'payroll.pay', 'report.read'],
    exp: ['expense.create'], vch: ['journal.read'], box: ['report.read'], bank: ['report.read'], stm: ['report.read'], acct: ['journal.read'], jbook: ['journal.read'],
    cur: ['report.read'], fa: ['report.read'], fin: ['report.read'], rep: ['report.read'], revrep: ['report.read'], close: ['period.lock', 'report.read'], yc: ['period.lock'],
    setup: ['config.edit', 'users.manage'], msgs: ['config.edit', 'report.read'], tg: ['config.edit'], users: ['users.manage'], audit: ['audit.read']
  };
  /* 0.53 (ADR-49, docs «خريطة النظام الجديد», phase 1): five sections; each menu line is a hub whose screens open as tabs under the
     title. Every screen keeps its own address (#sreg, #fa…), so links, bookmarks and tests still land on it. [hub key, screens, label key] */
  const NAV = [
    ['gToday', [['dash', ['dash', 'ana'], 'hubDash'], ['today', ['shift', 'sales', 'mread', 'mpost', 'day', 'mtr'], 'hubToday']]],
    ['gStock', [['inv', ['inv', 'prc'], 'hubTanks'], ['stock', ['stock', 'pur', 'cnt'], 'hubStock']]],
    ['gParties', [['cust', ['cust', 'col'], 'hubCust'], ['supp', ['supp'], 'supp'], ['emp', ['emp'], 'emp']]],
    ['gBooks', [['vch', ['vch', 'exp'], 'hubVch'], ['box', ['box', 'bank'], 'hubBox'], ['acct', ['acct', 'jbook', 'stm', 'fa'], 'hubAcct'], ['reports', ['fin', 'rep', 'sreg', 'revrep'], 'hubReports'], ['close', ['close', 'yc'], 'hubClose']]],
    ['gAdmin', [['setup', ['setup', 'users', 'msgs', 'tg', 'cur', 'audit'], 'hubSetup']]]
  ];
  const canOpen = (k) => !!VIEWS[k] && cd(...(SCREEN_PERMS[k] || ['read']));
  const allowedTabs = () => NAV.flatMap(([, hubs]) => hubs.flatMap(([, ks]) => ks.filter(canOpen)));
  /** The hub that holds a screen: [group, hubKey, its open screens, label]. */
  const hubOf = (k) => { for (const [g, hubs] of NAV) for (const [hub, ks, lbl] of hubs) if (ks.includes(k)) return [g, hub, ks.filter(canOpen), lbl]; return null; };
  const closeMenu = () => { document.querySelector('.side')?.classList.remove('open'); document.querySelector('.scrim')?.classList.remove('open'); };
  /* 0.30: menu groups fold (remembered on this device); the group of the open screen always shows */
  let navShut; try { navShut = new Set(JSON.parse(localStorage.getItem('navShut') || '[]')); } catch { navShut = new Set(); }
  function navGroup(g, ks, link) {
    if (!ks.length) return null;
    const open = !navShut.has(g) || ks.some(([, kk]) => kk.includes(S.tab));
    const gi = h('div', { class: 'gi' + (open ? '' : ' shut'), id: 'gi-' + g }, h('div', null, ks.map(link)));
    const btn = h('button', { type: 'button', class: 'grp', 'aria-expanded': String(open), 'aria-controls': 'gi-' + g, onclick: () => {
      const shut = gi.classList.toggle('shut'); btn.setAttribute('aria-expanded', String(!shut)); if (shut) navShut.add(g); else navShut.delete(g);
      try { localStorage.setItem('navShut', JSON.stringify([...navShut])); } catch { /* private mode */ } } }, h('span', null, T(g)), icon('chev', 14));
    return [btn, gi];
  }
  const signOut = guard(async () => { await api('POST', '/api/auth/logout'); S.user = null; authScreen(); });
  async function render() {
    applyPrefs(); const main = h('main', { id: 'main', tabindex: '-1' });   // -1: the skip link can put the focus here
    const fieldWas = ((a) => a && a.id && a.closest && a.closest('#main') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) ? a.id : null)(document.activeElement);   // a save from a field: back to it
    const sideTop = document.querySelector('.side')?.scrollTop || 0;      // keep the menu where it was when a screen is opened
    const firstDraw = !root.querySelector('.layout');                     // after sign-in or a reload the focus stays put: the first Tab is the skip link's
    const tabs = allowedTabs(); if (!tabs.includes(S.tab)) S.tab = tabs[0] || 'dash';
    if (location.hash !== '#' + S.tab) history.replaceState(null, '', '#' + S.tab);
    const here = hubOf(S.tab);
    const link = ([hub, ks, lbl]) => { const open = ks.filter(canOpen); return h('a', { href: '#' + open[0], 'aria-current': here && here[1] === hub ? 'page' : null, onclick: closeMenu }, icon(PATHS[hub] ? hub : open[0]), h('span', null, T(lbl))); };
    const side = h('aside', { class: 'side', 'aria-label': T('menu') },
      h('div', { class: 'brand' }, h('div', { class: 'name' }, (S.brand && S.brand.name) || (S.st && S.st.name) || 'FuelPro', h('small', null, (S.brand && S.brand.activity) || T('tagline2'))),
        S.brand && S.brand.logo ? h('img', { class: 'mark logo', src: S.brand.logo, alt: '' }) : h('div', { class: 'mark' }, icon('sales', 22))),
      NAV.map(([g, hubs]) => navGroup(g, hubs.filter(([, ks]) => ks.some(canOpen)), link)));
    const scrim = h('div', { class: 'scrim', onclick: closeMenu });
    const openMenu = () => { side.classList.add('open'); scrim.classList.add('open'); };
    /* every table on the screen -> one .xlsx workbook, one sheet per table, named after its heading */
    const exportScreen = () => {
      document.querySelectorAll('#main [data-expand]').forEach(b => b.click());   // long lists shown in parts: put every row on screen first
      const X = window.FPXLSX, tables = [...document.querySelectorAll('#main table')].filter(t => t.rows.length > 1 && t.offsetParent !== null);
      if (!X || !tables.length) { toast(T('xlsxNone')); return; }
      const sheets = tables.map((t, i) => { const box = t.closest('.an-card, section, .sec, .card, .modal') || document.getElementById('main');
        const head = box.querySelector('h2, h3'); const { rows, header } = X.tableRows(t);
        return { name: (head ? head.innerText.split(String.fromCharCode(10))[0] : T(S.tab)) || 'Sheet' + (i + 1), rows, header, rtl: P.lang === 'ar' }; });
      const bytes = X.build({ sheets, title: T(S.tab) });
      const a2 = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: `${T(S.tab)} ${todayIso()}.xlsx` });
      document.body.append(a2); a2.click(); setTimeout(() => { URL.revokeObjectURL(a2.href); a2.remove(); }, 1000); };
    /* 0.64: one 52 px line — title, the hub's screens as tabs beside it, then search, alerts and the user's menu. The page's name appears once. */
    const subnav = here && here[2].length > 1 ? h('nav', { class: 'subnav', id: 'subnav', 'aria-label': T(here[3]) }, here[2].map(k => h('a', { href: '#' + k, 'aria-current': S.tab === k ? 'page' : null }, T(k)))) : null;
    const uMenu = h('div', { class: 'umenu', id: 'umenu', role: 'menu', hidden: true },
      h('button', { type: 'button', role: 'menuitem', onclick: () => { closeU(); prefsDialog(); } }, T('prefs')),
      h('button', { type: 'button', role: 'menuitem', onclick: () => { closeU(); accountDialog(); } }, S.user.name),
      h('button', { type: 'button', role: 'menuitem', onclick: () => { toggleTheme(); } }, T('theme')),
      h('button', { type: 'button', role: 'menuitem', title: T('xlsxHelp'), onclick: () => { closeU(); exportScreen(); } }, 'Excel'),
      h('button', { type: 'button', role: 'menuitem', class: 'danger', onclick: () => { closeU(); signOut(); } }, T('signOut')));
    const uBtn = h('button', { class: 'btn ghost sm umbtn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': 'umenu', title: S.user.name, onclick: (e) => { e.stopPropagation(); if (uMenu.hidden) openU(); else closeU(); } },
      h('span', { class: 'uav', 'aria-hidden': 'true' }, [...(S.user.name || '?')][0]), h('span', { class: 'un' }, S.user.name), icon('chev', 14));
    function closeU() { uMenu.hidden = true; uBtn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', closeU); }
    function openU() { uMenu.hidden = false; uBtn.setAttribute('aria-expanded', 'true'); setTimeout(() => document.addEventListener('click', closeU), 0); uMenu.querySelector('button')?.focus(); }
    uMenu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeU(); uBtn.focus(); } });
    const top = h('div', { class: 'top' },
      h('button', { class: 'iconbtn menubtn', 'aria-label': T('menu'), onclick: openMenu }, icon('menu')),
      h('h1', { class: 'ttl' }, T(S.tab)),
      subnav ? h('button', { class: 'tabsbtn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'subnav', 'aria-label': T(here[3]), onclick: (e) => { const o = top.classList.toggle('tabs-open'); e.currentTarget.setAttribute('aria-expanded', String(o)); } }, icon('chev', 16)) : null,
      subnav,
      h('div', { class: 'tools' },
        /* the name gives way first on a narrow laptop (app.css): aria-label and title keep it for a screen reader and a pointer */
        h('button', { class: 'btn ghost sm wide jumpbtn', type: 'button', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'Control+K', 'aria-label': T('jump'), title: T('jump'), onclick: () => quickJump() }, icon('search', 18), h('span', { class: 'jl' }, T('jump')), h('kbd', { dir: 'ltr', 'aria-hidden': 'true' }, 'Ctrl K')),
        S.stations.length > 1 && h('select', { id: 'stSel', class: 'compact', 'aria-label': T('station'), onchange: guard(async (e) => { S.sid = +e.target.value; await loadBase(); render(); }) }, S.stations.map(s => h('option', { value: s.id, selected: s.id === S.sid }, s.name))),
        cd('report.read') ? h('button', { id: 'bell', class: 'iconbtn bell', 'aria-label': T('alerts'), title: T('alerts'), onclick: () => window.FP.showAlerts && window.FP.showAlerts() }, icon('bell'), h('span', { id: 'bellN', class: 'bell-n' })) : null,
        h('div', { class: 'uwrap' }, uBtn, uMenu)));
    const bottom = h('nav', { class: 'bottom', 'aria-label': T('menu') }, ['dash', 'sales', 'shift'].filter(k => tabs.includes(k)).map(k => h('a', { href: '#' + k, 'aria-current': S.tab === k ? 'page' : null, title: T(k) }, icon(k, 22), D['bn.' + k] ? T('bn.' + k) : T(k))),   // short names: one line each
      h('button', { type: 'button', class: 'bn-jump', 'aria-haspopup': 'dialog', onclick: () => quickJump() }, icon('search', 22), T('bnJump')),   // 0.63: find a screen or a statement in one tap
      h('a', { href: '#', onclick: (e) => { e.preventDefault(); openMenu(); } }, icon('menu', 22), T('more')));
    side.append(h('div', { class: 'grp' }, T('account')), h('a', { href: '#', onclick: (e) => { e.preventDefault(); closeMenu(); accountDialog(); } }, icon('users'), h('span', null, S.user.name)), h('a', { href: '#', onclick: (e) => { e.preventDefault(); closeMenu(); prefsDialog(); } }, icon('setup'), h('span', null, T('prefs'))), h('a', { href: '#', onclick: (e) => { e.preventDefault(); closeMenu(); KB.help(); } }, icon('setup'), h('span', null, T('kb'))),
      /* on the phone these leave the crowded top bar and live here (app.css: .ph-only) */
      h('a', { href: '#', class: 'ph-only xl', onclick: (e) => { e.preventDefault(); closeMenu(); exportScreen(); } }, icon('xls'), h('span', null, 'Excel')),   // .xl: shown from 1099 px down (app.css)
      h('a', { href: '#', class: 'ph-only th', onclick: (e) => { e.preventDefault(); toggleTheme(); } }, icon('theme'), h('span', null, T('theme'))),   // .th: shown from 1439 px down (app.css)
      h('a', { href: '#', class: 'ph-only', onclick: (e) => { e.preventDefault(); closeMenu(); signOut(); } }, icon('out'), h('span', null, T('signOut'))));
    const skel = h('main', { class: 'skel', 'aria-busy': 'true' }, h('div', { class: 'sk h1' }), h('div', { class: 'row4' }, h('div', { class: 'sk' }), h('div', { class: 'sk' }), h('div', { class: 'sk' }), h('div', { class: 'sk' })), h('div', { class: 'sk big' }));
    countNow = !countedTabs.has(S.tab); countedTabs.add(S.tab);
    const view = (async () => { try { await VIEWS[S.tab](main); } catch (e) { toast(e.message); } })();   // the data loads while the page changes
    /* 0.63: the first Tab stop skips the menu (WCAG 2.4.1); it goes to the screen, not to an address (#main is no screen) */
    const skip = h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); const mm = document.getElementById('main'); if (mm) mm.focus(); } }, T('skipMain'));
    await viewTransition(() => { root.replaceChildren(skip, h('div', { class: 'layout' }, side, h('div', { class: 'content' }, top, skel)), scrim, bottom); side.scrollTop = sideTop; placeInk(side); syncNet(); });
    await view;
    if (!skel.isConnected) return;                        // another navigation replaced this screen meanwhile
    skel.replaceWith(main); fitTables(main); animateIn(main);   // columns fitted before the first paint: no jump (CLS 0)
    /* 0.63: the link or button that changed the screen is gone with the old page, so the focus fell back to the page itself and the
       next Tab started at the top of the menu. It now lands on the new screen's title (a screen reader says where it is) — only when
       nothing else holds it: an open dialog or a field keeps its focus. */
    const fa = document.activeElement;
    if (!firstDraw && (!fa || fa === document.body) && !document.querySelector('.modal')) {
      const back = fieldWas && document.getElementById(fieldWas);   // Enter in a form's last field saved it: the same field of the fresh form, ready for the next entry
      if (back && main.contains(back) && !back.disabled && back.offsetParent !== null) back.focus({ preventScroll: true });
      else { const t1 = document.querySelector('.top h1'); if (t1) { t1.tabIndex = -1; t1.focus({ preventScroll: true }); } }
    }
    if (window.FP && window.FP.bellRefresh) window.FP.bellRefresh();
  }
  /* entrance: sections rise one after another (30 ms apart, eight at most); fills take their size at once and grow by a
     transform (public/motion.css) */
  function animateIn(el) {
    [...el.children].forEach((c, i) => { c.classList.add('reveal'); c.style.setProperty('--i', Math.min(i, 7)); });
    el.querySelectorAll('[data-h]').forEach(e => { e.style.height = e.dataset.h + '%'; });
    el.querySelectorAll('[data-w]').forEach(e => { e.style.width = e.dataset.w + '%'; });
  }
  /* a page change through the View Transitions API (the old page fades in 120 ms, the new one comes in 200 ms, the title glides);
     without it, or with reduced motion, the change is immediate. Resolves once the new page is in the document. */
  function viewTransition(update) {
    if (!document.startViewTransition || calm() || document.hidden) { update(); return Promise.resolve(); }
    try { const t = document.startViewTransition(update); t.ready.catch(() => {}); t.finished.catch(() => {}); return t.updateCallbackDone.catch(() => {}); }   // a newer page change skips this one: not an error
    catch { update(); return Promise.resolve(); }
  }
  /* the menu's gold mark slides from the screen that was open to the one that is now */
  let inkY = null;
  function placeInk(side) {
    const a = side.querySelector('a[aria-current=page]'); if (!a) return;
    const ink = h('i', { class: 'side-ink', 'aria-hidden': 'true' }); side.append(ink);
    const sb = side.getBoundingClientRect(), ab = a.getBoundingClientRect(); if (!ab.height) return;
    const y = ab.top - sb.top + side.scrollTop + 8;
    ink.style.height = (ab.height - 16) + 'px'; ink.style.transition = 'none'; ink.style.transform = `translateY(${inkY == null ? y : inkY}px)`; ink.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => { ink.style.transition = ''; ink.style.transform = `translateY(${y}px)`; inkY = y; }));
  }
  /* 0.51 (ADR-47): every tab bar gets one gold line that slides under the open tab. A 1 px line stretched by scaleX, so only a
     transform moves; offsetLeft is the same physical measure for the line and the tab in both directions and ignores the scroll. */
  function inkTabs() {
    document.querySelectorAll('.tabs').forEach((bar) => {
      const b = bar.querySelector('button[aria-selected=true]'); let ink = bar.querySelector(':scope > .tab-ink');
      if (!b || !b.offsetWidth) { if (ink && !b) ink.remove(); return; }
      const fresh = !ink; if (fresh) { ink = h('i', { class: 'tab-ink', 'aria-hidden': 'true' }); ink.style.transition = 'none'; bar.append(ink); bar.classList.add('inked'); }
      const w = Math.max(12, b.offsetWidth - 24);
      ink.style.transform = `translateX(${b.offsetLeft - ink.offsetLeft + (b.offsetWidth - w) / 2}px) scaleX(${w})`;
      if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => { ink.style.transition = ''; }));
    });
  }
  { let q = 0; const soon = () => { if (!q) q = requestAnimationFrame(() => { q = 0; inkTabs(); }); };
    new MutationObserver(soon).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] });
    window.addEventListener('resize', soon); if (document.fonts) document.fonts.ready.then(soon); }
  /* 0.51: a soft light follows the pointer over the figure tiles (a pseudo-element moved by a transform; mouse only) */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let q = 0, ev = null;
    document.addEventListener('pointermove', (e) => { ev = e; if (!q) q = requestAnimationFrame(() => {
      q = 0; const el = ev.target instanceof Element ? ev.target.closest('.kpi,.stat') : null; if (!el) return;
      const r = el.getBoundingClientRect(), rtl = document.documentElement.dir === 'rtl';
      el.style.setProperty('--mx', Math.round(ev.clientX - (rtl ? r.right : r.left)) + 'px'); el.style.setProperty('--my', Math.round(ev.clientY - r.top) + 'px');
    }); }, { passive: true });
  }
  /* 0.63: the station's network drops now and then. While the browser is offline a strip under the title says so — it rides with the
     sticky title bar on every screen — and when the connection is back a toast says saving works again. Display only. */
  const netBar = h('div', { class: 'netbar', role: 'status' }, icon('offline', 18), h('span'));
  function syncNet() {
    const top = document.querySelector('.top'); netBar.lastChild.textContent = T('offline');
    if (navigator.onLine === false && top) { if (netBar.parentElement !== top) top.append(netBar); } else netBar.remove();
  }
  addEventListener('offline', () => { syncNet(); announce(T('offline')); });
  addEventListener('online', () => { const was = netBar.isConnected; syncNet(); if (was) toast(T('online')); });

  /* 0.63 quick jump (Ctrl+K, «الانتقال السريع» in the title bar, «بحث» in the phone bar): every screen this user may open, the «new …»
     entries, and every customer and supplier (Enter opens the statement). Found in any of the three languages and in any spelling of
     hamza / taa marbuta / alef maqsura (F.normAr, the customer search's own rule). Display only: it moves between screens. */
  let jumpSupp = null;   // { sid, list }: the suppliers as last read for the palette (customers are already in S)
  function quickJump() {
    if (!S.user || document.querySelector('.modal')) return;
    const norm = (s) => (window.FP.normAr ? window.FP.normAr(s) : String(s ?? '').toLowerCase().trim());
    const all3 = (k) => (D[k] ? D[k].join(' ') : k);
    const items = [], GROUPS = ['jumpActs', 'jumpScreens', 'jumpCust', 'jumpSupp'], LIMIT = { jumpActs: 4, jumpScreens: 8, jumpCust: 6, jumpSupp: 6 };
    const add = (grp, label, sub, ic, run, more) => items.push({ grp, label, sub, ic, run, hay: norm([label, sub, more].join(' ')) });
    const go = (k, set) => () => {   // unsaved entries ask first, as any other way of leaving the screen does (the same screen redrawn included)
      if (KB.dirty && KB.dirty.isConnected && !confirm(T('unsavedQ'))) return;
      KB.dirty = null; m.remove(); if (set) set(); if (S.tab === k) render(); else location.hash = '#' + k; };
    if (cd('sale.create') && canOpen('sales')) add('jumpActs', T('newSale'), T('sales'), 'sales', go('sales'), all3('newSale') + ' ' + all3('newSaleBtn'));
    if (cd('voucher.create') && canOpen('vch')) {
      add('jumpActs', T('newReceipt'), T('vch'), 'vch', go('vch', () => { S.vTab = 'receipt'; }), all3('newReceipt'));
      add('jumpActs', T('newPayment'), T('vch'), 'vch', go('vch', () => { S.vTab = 'payment'; }), all3('newPayment'));
    }
    for (const k of allowedTabs()) { const hb = hubOf(k);
      add('jumpScreens', T(k), hb ? T(hb[3] !== k ? hb[3] : hb[0]) : '', PATHS[k] ? k : (hb ? hb[1] : 'menu'),
        go(k, () => { if (k === 'cust') S.stmt = null; if (k === 'supp') S.suppStmt = null; if (k === 'vch') S.vTab = 'list'; }), all3(k) + (hb ? ' ' + all3(hb[3]) : '')); }
    const party = (grp, p, k, key) => add(grp, p.name, [p.ref, p.phone].filter(Boolean).join(' · '), k, go(k, () => { S[key] = p.id; }), String(p.id));
    if (canOpen('cust')) for (const c of S.customers || []) party('jumpCust', c, 'cust', 'stmt');
    const find = (q) => {
      const n = norm(q), words = n ? n.split(' ') : [];
      if (!words.length) return items.filter(it => it.grp === 'jumpActs' || it.grp === 'jumpScreens');   // nothing typed: the entries and every screen, a map of the system
      const per = {};
      return items.map((it, i) => ({ it, i, l: norm(it.label) })).filter(x => words.every(w => x.it.hay.includes(w)))
        .map(x => ({ ...x, r: x.l.startsWith(n) ? 0 : (' ' + x.l).includes(' ' + words[0]) ? 1 : 2 }))
        .sort((a, b) => GROUPS.indexOf(a.it.grp) - GROUPS.indexOf(b.it.grp) || a.r - b.r || a.i - b.i)
        .filter(x => (per[x.it.grp] = (per[x.it.grp] || 0) + 1) <= LIMIT[x.it.grp]).map(x => x.it);
    };
    const lid = 'jl' + Math.random().toString(36).slice(2, 8);
    const inp = h('input', { type: 'search', class: 'jump-in', placeholder: T('jumpPh'), 'aria-label': T('jump'), role: 'combobox', 'aria-expanded': 'true', 'aria-controls': lid,
      'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go' });
    const list = h('div', { id: lid, class: 'jump-list', role: 'listbox', 'aria-label': T('jump') }), none = h('p', { class: 'jump-none', hidden: true }, T('jumpNone'));
    const count = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    const keys = h('p', { class: 'jump-keys', 'aria-hidden': 'true' }, h('kbd', null, '↑↓'), ' ', T('jumpMove'), h('kbd', null, 'Enter'), ' ', T('jumpGo'), h('kbd', null, 'Esc'), ' ', T('jumpEsc'));
    let shown = [], active = -1;
    const opts = () => [...list.querySelectorAll('[role=option]')];
    const mark = (i, scroll = true) => { const os = opts(); active = os.length ? (i + os.length) % os.length : -1;
      os.forEach((o, k) => o.setAttribute('aria-selected', String(k === active)));
      if (active >= 0) { inp.setAttribute('aria-activedescendant', os[active].id); if (scroll) os[active].scrollIntoView({ block: 'nearest' }); } else inp.removeAttribute('aria-activedescendant'); };
    const draw = () => {
      shown = find(inp.value); const groups = [];
      shown.forEach((it, i) => { let g = groups[groups.length - 1];
        if (!g || g.key !== it.grp) { const hid = lid + '-g' + groups.length; g = { key: it.grp, el: h('div', { role: 'group', 'aria-labelledby': hid }, h('div', { id: hid, class: 'jump-g', role: 'presentation' }, T(it.grp))) }; groups.push(g); }
        g.el.append(h('div', { id: lid + '-' + i, role: 'option', 'aria-selected': 'false', class: 'jump-o', 'data-i': i }, h('span', { class: 'jump-ic', 'aria-hidden': 'true' }, icon(it.ic, 18)),
          h('span', { class: 'jump-l' }, it.label), it.sub ? h('span', { class: 'jump-s' }, it.sub) : null)); });
      list.replaceChildren(...groups.map(g => g.el)); none.hidden = shown.length > 0; count.textContent = T('jumpCount', { n: shown.length }); mark(0);
    };
    inp.addEventListener('input', draw);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(active + (e.key === 'ArrowDown' ? 1 : -1)); return; }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const it = shown[active]; if (it) it.run(); }
    });
    list.addEventListener('click', (e) => { const o = e.target.closest('[role=option]'); if (o) shown[+o.dataset.i].run(); });
    list.addEventListener('pointermove', (e) => { const o = e.target.closest('[role=option]'); if (o) { const i = opts().indexOf(o); if (i !== active) mark(i, false); } });   // the pointer marks, it does not scroll the list under itself
    const m = modal(T('jump'), h('div', { class: 'jump' }, inp, list, none, count, keys)); m.classList.add('jump-modal');
    draw();
    if (canOpen('supp')) {   // the last list at once, a fresh one a moment later (a supplier added since is found); what was typed meanwhile is matched again
      const fill = (sups) => { if (!m.isConnected) return; for (let i = items.length - 1; i >= 0; i--) if (items[i].grp === 'jumpSupp') items.splice(i, 1);
        for (const s of sups) party('jumpSupp', s, 'supp', 'suppStmt'); if (inp.value.trim()) draw(); };
      const sid = S.sid; if (jumpSupp && jumpSupp.sid === sid) fill(jumpSupp.list);
      api('GET', sp('/suppliers')).then((sups) => { jumpSupp = { sid, list: sups }; fill(sups); }, () => {});
    }
  }
  function toggleTheme() {
    const flip = () => { P.theme = isDark() ? 'light' : 'dark'; applyPrefs(); };
    if (document.startViewTransition && !calm()) return viewTransition(flip);
    document.documentElement.classList.add('theme-fade'); flip(); setTimeout(() => document.documentElement.classList.remove('theme-fade'), 600);
  }
  const tankViz = (t) => {
    const pct = t.capacity_ml ? Math.round(t.level_ml * 1000 / t.capacity_ml) / 10 : 0, dsl = /ديزل|diesel|gasoil|gazole|سولار/i.test(t.fuel_name || '');
    const low = t.min_ml > 0 ? t.level_ml <= t.min_ml : pct < 20;
    return h('div', { class: 'tankbox' },
      h('div', { class: 'tankviz' + (dsl ? ' dsl' : '') + (low ? ' low' : ''), role: 'img', 'aria-label': `${t.name} ${pct}%` }, h('div', { class: 'liquid', 'data-h': Math.min(100, pct) }), h('div', { class: 'shine' }), h('div', { class: 'pct' }, h('b', null, nfmt(0).format(pct) + '%'))),
      h('b', null, t.name), h('div', { class: 'muted' }, t.fuel_name, ' · ', vol(t.level_ml, 0)), h('div', { class: 'muted' }, T('of'), ' ', vol(t.capacity_ml, 0)),
      t.days_left != null ? h('div', { class: 'muted' }, T('daysLeft', { n: nfmt(0).format(Math.floor(t.days_left)) })) : null, low ? h('span', { class: 'low-pill' }, T('low')) : null);
  };
  const refresh = async () => { await loadBase(); render(); };

  /* ---------- views ---------- */
  const VIEWS = {
    async dash(main) {
      /* 0.64: no banner. Order: the figures strip, what needs a decision, the tanks, the week. Everything comes from data the server already gives. */
      const canRep = cd('report.read'), today = todayIso();
      const [d, cur, al, sm] = await Promise.all([api('GET', sp('/dashboard')), api('GET', sp('/shifts/current')).catch(() => ({ shift: null })),
        canRep ? api('GET', sp('/alerts')).catch(() => null) : null, canRep ? api('GET', sp(`/summary?from=${today}&to=${today}`)).catch(() => null) : null]);
      const go = (k) => () => { location.hash = '#' + k; };
      main.dataset.screen = 'dash';
      const y = d.series[d.series.length - 2], yg = y ? y.gross : 0;
      const vs = yg > 0 && d.sales.gross > 0 ? Math.round((d.sales.gross - yg) * 100 / yg) : null;
      const late = al && al.alerts.find(a => a.kind === 'late_customers');
      const cell = (tab, k, v, note, cls) => h('a', { class: 'cell ' + (cls || ''), href: '#' + tab }, h('span', { class: 'k' }, k), h('b', { class: 'v num' }, v), h('span', { class: 'n' }, note));
      const margin = sm ? sm.gross_margin : null;
      main.append(h('div', { class: 'strip', role: 'group', 'aria-label': T('dash') },
        cell('sales', T('salesToday'), countUp(h('span'), d.sales.gross, money), [vol(d.sales.qty, 0), ' · ', T('txCount', { n: nfmt(0).format(d.sales.n) }), vs != null ? ' · ' + (vs >= 0 ? '▲ ' : '▼ ') + T('u.vsYest', { p: nfmt(0).format(Math.abs(vs)) }) : ''], vs != null && vs < 0 ? 'warn' : ''),
        cell('box', T('u.cashSales'), money(d.sales.cash || 0), T('creditToday') + ': ' + money(d.sales.gross - (d.sales.cash || 0))),
        cell('cust', T('recv'), money(d.receivables), late ? T('u.overdue90') + ': ' + money(late.amount) : T('expToday') + ': ' + money(d.expenses), late ? 'bad' : ''),
        canRep ? cell('fin', T('u.margin'), margin != null ? money(margin) : T('u.noSummary'), margin != null && sm.totals.net ? T('u.ofSales', { p: nfmt(1).format(margin * 100 / sm.totals.net) }) : '') : null));
      /* what needs a decision: the smart alerts (src/alerts.js), one line and one button each */
      const rows = al ? al.alerts.slice(0, 5) : [];
      const line = (a) => (window.FP.alertLine ? window.FP.alertLine(a) : '');
      const decide = canRep ? h('section', { class: 'card pane' }, h('h2', null, T('u.decide'), al && al.alerts.length > 5 ? h('button', { class: 'linkbtn', type: 'button', onclick: () => window.FP.showAlerts && window.FP.showAlerts() }, T('u.showAll')) : null),
        rows.length ? h('ul', { class: 'decide' }, rows.map(a => h('li', { class: 'sev-' + a.severity },
          h('span', { class: 'dot', 'aria-hidden': 'true' }), h('div', { class: 'tx' }, h('b', null, T('al.' + a.kind), a.n > 1 ? ` (${a.n})` : ''), h('span', { class: 'muted' }, line(a))),
          h('a', { class: 'btn ghost sm', href: '#' + a.tab }, T(a.tab))))) : h('p', { class: 'note good' }, T(al ? 'u.allClear' : 'u.loadFail'))) : null;
      const fuelCls = (n) => /ديزل|diesel|gasoil|gazole|سولار/i.test(n || '') ? 'dsl' : /غاز|gas\b|lpg/i.test(n || '') ? 'gas' : 'pet';
      const tanks = h('section', { class: 'card pane' }, h('h2', null, T('u.tanksT'), h('span', { class: 'muted small' }, T('u.reorder'))),
        d.tanks.length ? h('ul', { class: 'tk' }, d.tanks.map(t => { const minPct = t.capacity_ml ? Math.min(100, t.min_ml * 100 / t.capacity_ml) : 0;
          const cov = t.days_left != null ? Math.floor(t.days_left) : null;
          const g = h('div', { class: 'gauge ' + fuelCls(t.fuel_name), role: 'img', 'aria-label': `${t.name} ${t.pct}%` }, h('i', { 'data-w': Math.min(100, t.pct) }), minPct ? h('u', { style: `inset-inline-start:${minPct}%`, title: T('u.reorder') }) : null);
          return h('li', null, h('div', { class: 'tk-h' }, h('b', null, h('span', { class: 'fd ' + fuelCls(t.fuel_name), 'aria-hidden': 'true' }), t.name),
            cov != null ? h('span', { class: 'pill ' + (cov <= 3 || t.low ? 'bad' : cov <= 7 ? 'warn' : 'ok') }, T('u.covers', { n: cov })) : null), g,
            h('div', { class: 'tk-f muted' }, h('span', { class: 'num' }, T('u.ofCap', { a: vol(t.level_ml, 0), b: vol(t.capacity_ml, 0) })), h('span', { class: 'num' }, nfmt(0).format(t.pct) + '%'))); }))
          : h('p', { class: 'muted' }, T('addFirst')),
        cur.shift ? h('div', { class: 'shiftline' }, h('span', { class: 'live' }, h('i'), T('liveShift', { n: cur.shift.id })), cd('shift.open', 'shift.approve') ? h('button', { class: 'btn ghost sm', type: 'button', onclick: go('shift') }, T('shift')) : null) : null);
      /* the week: a bar's height is its share of the best day; each day takes the focus to show date, amount and litres */
      const max = Math.max(1, ...d.series.map(x => x.gross)), series = P.lang === 'ar' ? d.series.slice().reverse() : d.series, narrow = matchMedia('(max-width:480px)').matches;
      const bars = h('div', { class: 'bars', role: 'list', 'aria-label': T('u.week') }, series.map(x => {
        const tip = `${fdate(x.date)} · ${money(x.gross)} · ${vol(x.qty_ml, 0)}`;
        const col = h('div', { role: 'listitem', tabindex: '0', class: x.date === d.today ? 'today' : null, 'data-tip': tip, 'aria-label': tip },
          h('div', { class: 'plot', 'aria-hidden': 'true' }, h('b', null, x.gross ? nfmt(narrow ? 0 : 1).format(x.gross / Math.pow(10, dec()) / 1000) : ''), h('i')),
          h('span', { 'aria-hidden': 'true' }, dtf({ day: 'numeric', month: 'numeric' }).format(new Date(x.date + 'T12:00:00Z'))));
        col.style.setProperty('--h', String(Math.max(1.5, Math.round(x.gross * 1000 / max) / 10)));
        return col; }));
      const week = h('section', { class: 'card pane' }, h('h2', null, T('u.week'), h('span', { class: 'muted small' }, T('last7'))), bars);
      main.append(h('div', { class: 'dash-grid' }, h('div', { class: 'dg-main' }, decide, week), h('div', { class: 'dg-side' }, tanks)));
    },
    async sales(main) {
      if (!S.pumps.length) return main.append(sec(null, h('p', { class: 'muted' }, T('addFirst'))));
      const pump = h('select', { id: 'sPump' }, S.pumps.map(p => h('option', { value: p.id }, `${p.name} — ${p.fuel_name}`)));
      const open = h('input', { id: 'sOpen', readonly: true }), close = h('input', { id: 'sClose', inputmode: 'decimal' }), qty = h('input', { id: 'sQty', inputmode: 'decimal' }), preview = h('div', { class: 'hint', id: 'sPrev' });
      const type = sel('sType', [['cash', T('cash')], ['credit', T('credit')]], 'cash'), cust = window.FP.partyPick(S.customers, { type: 'customer', id: 'sCust' }); const custW = field(T('customer'), cust); custW.hidden = true;
      const paper = h('input', { id: 'sPaper', autocomplete: 'off', maxlength: 30 }), paperW = field(T('dpPaperNo'), paper); paperW.hidden = true;
      const disc = h('input', { id: 'sDisc', inputmode: 'decimal', placeholder: T('discHint') }); const discW = cd('sale.discount') ? field(T('discount'), disc) : null;
      const discOf = (amount) => { const v = disc.value.trim(); if (!v || !discW) return {}; if (/%$/.test(v)) { const p = Number(v.slice(0, -1).replace(',', '.')); return p > 0 ? { discount_bp: Math.round(p * 100), off: Math.round(amount * p / 100) } : {}; } const m = parseDec(v, dec()); return m > 0 ? { discount: m, off: m } : {}; };
      const cur = () => S.pumps.find(x => x.id === +pump.value);
      const sync = () => { open.value = priceFree(cur().meter_ml); upd(); };
      const upd = () => { const f = S.fuels.find(x => x.id === cur().fuel_id); let ml = null; if (close.value.trim()) { const c = volMl(close.value); ml = c == null ? null : c - cur().meter_ml; } else if (qty.value.trim()) ml = volMl(qty.value); const amt = ml > 0 && f && f.price_e4 ? Math.round(ml * f.price_e4 / 1e7) : 0, d = amt ? discOf(amt) : {};
        preview.textContent = amt ? `${vol(ml, 3)} × ${priceShow(f.price_e4)} ≈ ${money(amt)}` + (d.off ? ` − ${T('discount')} ${money(d.off)} = ${money(amt - d.off)}` : '') : ''; };
      pump.onchange = () => { close.value = ''; qty.value = ''; sync(); }; type.onchange = () => { custW.hidden = paperW.hidden = type.value !== 'credit'; }; close.oninput = () => { qty.value = ''; upd(); }; qty.oninput = () => { close.value = ''; upd(); }; disc.oninput = () => upd();
      let cid = crypto.randomUUID();
      const form = h('form', { class: 'card', autocomplete: 'off', onsubmit: guard(async (e) => {
        e.preventDefault(); const p = cur();
        if (type.value === 'credit' && !cust.value) throw new Error(T('pickCustomer'));
        const body = { client_id: cid, pump_id: p.id, expected_open_ml: p.meter_ml, pay_type: type.value, ...(type.value === 'credit' ? { customer_id: +cust.value } : {}) };
        if (S.salesDate !== todayIso()) body.date = S.salesDate;
        if (close.value.trim()) body.close_ml = num(close.value, volMl); else body.quantity_ml = num(qty.value, volMl);
        { const d = discOf(1); if (d.discount) body.discount = d.discount; if (d.discount_bp) body.discount_bp = d.discount_bp; }
        if (type.value === 'credit' && paper.value.trim()) body.paper_no = paper.value.trim();
        let saved; try { saved = await askChecks((flags) => api('POST', sp('/sales'), { ...body, ...flags })); } catch (er) { if (er.code === 'METER_MISMATCH') await loadBase(); throw er; }
        if (!saved) { paper.focus(); return; }
        cid = crypto.randomUUID(); disc.value = ''; paper.value = '';
        /* a credit sale: one tap tells the customer (WhatsApp or SMS) the amount and the new balance */
        toast(body.pay_type === 'credit' && saved.id && window.FP.sendMsg ? h('span', null, T('saved'), ' ', h('button', { class: 'btn wa-btn sm', type: 'button', onclick: () => window.FP.sendMsg('sale', saved.id) }, window.FP.waIcon(), ' ', T('msgCustomer'))) : T('saved'));
        await refresh();
      }) }, h('h2', null, T('newSale')), h('div', { class: 'grid' }, field(T('pump'), pump), field(T('prevMeter', { u: uLbl() }), open), field(T('closeMeter', { u: uLbl() }), close), field(T('qtyOr', { u: uLbl() }), qty), field(T('payType'), type), custW, paperW, discW), preview, h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save'))));
      const list = sec(null); main.append(form, list); sync(); await salesList(list);
    },
    async stock(main) {
      const tl = (t) => `${t.name} — ${t.fuel_name}`; const tankSel = (id) => sel(id, S.tanks.map(t => [t.id, tl(t)]));
      const dT = tankSel('dTank'), dQ = h('input', { id: 'dQty', inputmode: 'decimal' }), dC = h('input', { id: 'dCost', inputmode: 'decimal' }), dV = h('input', { id: 'dVat', inputmode: 'decimal' }), dS = h('input', { id: 'dSup' }), dP = sel('dPay', [['bank', T('mBank')], ['cash', T('mCash')], ['credit', T('mCredit')]]);
      const sups = cd('supplier.manage', 'supplier.pay', 'report.read') ? await api('GET', sp('/suppliers')) : []; const dSup = sel('dSupId', [['', '—'], ...sups.map(x => [x.id, x.name])]);
      const gT = tankSel('gTank'), gL = h('input', { id: 'gLevel', inputmode: 'decimal' }), gN = h('input', { id: 'gNote' });
      const dels = await api('GET', sp('/deliveries?limit=15'));
      main.append(sec(T('tanks'), table([T('tank'), T('fuel'), T('level', { u: uLbl() }), T('capacity', { u: uLbl() })], S.tanks.map(t => [t.name, t.fuel_name, volNum(t.level_ml, 2), volNum(t.capacity_ml, 0)]))),
        S.tanks.length && cd('delivery.create', 'adjust.create') ? h('div', { class: 'grid2' },
          h('form', { class: 'card', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); const b = { tank_id: +dT.value, quantity_ml: num(dQ.value, volMl), cost_e4: num(dC.value, priceE4), pay_type: dP.value, ...(dSup.value ? { supplier_id: +dSup.value } : { supplier: dS.value || undefined }) }; if (dV.value.trim()) b.vat = num(dV.value, (v) => parseDec(v, dec())); await api('POST', sp('/deliveries'), b); toast(T('saved')); await refresh(); }) },
            h('h2', null, T('delivery')), h('div', { class: 'grid' }, field(T('tank'), dT), field(T('qty') + ` (${uLbl()})`, dQ), field(T('costU', { u: uLbl() }), dC), S.st.vat_bp > 0 && field(T('vatPart'), dV), field(T('payType'), dP), sups.length ? field(T('supp'), dSup) : field(T('supplier'), dS)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save')))),
          h('form', { class: 'card', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); await api('POST', sp('/adjustments'), { tank_id: +gT.value, after_ml: num(gL.value, volMl), note: gN.value }); toast(T('saved')); await refresh(); }) },
            h('h2', null, T('dip')), h('div', { class: 'grid' }, field(T('tank'), gT), field(T('measured', { u: uLbl() }), gL), field(T('noteReq'), gN)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save'))))) : null,
        sec(T('recentDel'), dels.length ? table([T('date'), T('tank'), T('qty') + ` (${uLbl()})`, T('costU', { u: uLbl() }), T('net'), T('supplier'), ''], dels.map(x => [fdate(x.business_date), x.tank_name, volNum(x.quantity_ml), priceShow(x.cost_e4), x.voided_at ? h('span', { class: 'muted' }, T('voided')) : money(x.net), x.supplier || '',
          !x.voided_at && cd('delivery.void') ? voidBtn(() => `/deliveries/${x.id}/void`) : ''])) : h('p', { class: 'muted' }, T('noData'))));
    },
    async exp(main) {
      const [y, mo] = S.expMonth.split('-').map(Number), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      const rows = await api('GET', sp(`/expenses?from=${S.expMonth}-01&to=${S.expMonth}-${String(last).padStart(2, '0')}&limit=200`));
      const dt = h('input', { id: 'eDate', type: 'date', value: todayIso(), max: todayIso() }), cat = sel('eCat', CATS.map(c => [c, T('cat.' + c)])), amt = h('input', { id: 'eAmt', inputmode: 'decimal' }), vat = h('input', { id: 'eVat', inputmode: 'decimal' }), nt = h('input', { id: 'eNote' }), em = sel('eMethod', [['cash', T('mCash')], ['bank', T('mBank')]]);
      const month = h('input', { id: 'eMonth', type: 'month', value: S.expMonth, onchange: (e) => { if (e.target.value) { S.expMonth = e.target.value; render(); } } });
      const live = rows.filter(r => !r.voided_at);
      main.append(h('form', { class: 'card', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); const b = { date: dt.value, category: cat.value, gross: num(amt.value, (v) => parseDec(v, dec())), note: nt.value || undefined, method: em.value }; if (vat.value.trim()) b.vat = num(vat.value, (v) => parseDec(v, dec())); await api('POST', sp('/expenses'), b); S.expMonth = dt.value.slice(0, 7); toast(T('saved')); await refresh(); }) },
        h('h2', null, T('exp')), h('div', { class: 'grid' }, field(T('date'), dt), field(T('category'), cat), field(T('amount'), amt), S.st.vat_bp > 0 && field(T('vatPart'), vat), field(T('method'), em), field(T('note'), nt)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save')))),
        sec(null, h('div', { class: 'row' }, field(T('month'), month), h('span', { class: 'chip' }, T('total'), ': ', h('b', null, money(live.reduce((a, r) => a + r.gross, 0))))),
          rows.length ? table([T('date'), T('category'), T('note'), T('vat'), T('amount'), ''], rows.map(r => [fdate(r.business_date), D['cat.' + r.category] ? T('cat.' + r.category) : r.category, r.note || '', money(r.vat), r.voided_at ? h('span', { class: 'muted' }, T('voided')) : h('b', null, money(r.gross)), !r.voided_at && cd('expense.void') ? voidBtn(() => `/expenses/${r.id}/void`) : ''])) : h('p', { class: 'muted' }, T('noData'))));
    },
    async cust(main) {
      const ck = h('input', { id: 'cKind', maxlength: 40, list: 'dlCustKind' }), cr = h('input', { id: 'cRegion', maxlength: 60 });   // G-20
      const nm = h('input', { id: 'cName' }), ph = h('input', { id: 'cPhone', inputmode: 'tel' }), cl = h('input', { id: 'cLimit', inputmode: 'decimal' }), ct = h('input', { id: 'cTerms', inputmode: 'numeric', value: '30' }), co = h('input', { id: 'cOpen', inputmode: 'decimal' }), pm = sel('pMethod', [['cash', T('mCash')], ['bank', T('mBank')]]), pc = window.FP.partyPick(S.customers, { type: 'customer', id: 'pCust' }), pa = h('input', { id: 'pAmt', inputmode: 'decimal' });
      if (S.stmt && S.customers.find(c => c.id === S.stmt) && F_STMT && await F_STMT(main, 'customer')) return;
      const stm = '';   // the old inline statement is shown by F_STMT now ('' appends nothing; null used to print «null»)
      main.append(S.customers.length && window.FP.partyList ? window.FP.partyList('customer', S.customers, (id) => { S.stmt = id; render(); }) : sec(T('cust'), empty(T('emptyParties'), cd('customer.create') ? T('emptyPartiesHint') : null)),
        stm && sec(T('stmt') + ': ' + stm.customer.name, table([T('date'), T('desc'), T('debit'), T('creditCol'), T('balance'), ''], stm.entries.map(e => [fdate(e.date), e.kind === 'opening' ? T('openingBal') : e.kind === 'sale' ? T('saleRow', { f: e.fuel_name, q: vol(e.quantity_ml) }) : e.kind === 'journal' ? T('src.' + e.source) + (e.ref_no ? ' ' + e.ref_no : '') + (e.note ? ' — ' + e.note : '') : T('payRow') + (e.note ? ' — ' + e.note : ''), e.debit ? money(e.debit) : '', e.credit ? money(e.credit) : '',
          e.voided ? h('span', { class: 'muted' }, T('voided')) : h('b', null, money(e.balance)), e.kind === 'payment' && !e.voided && cd('payment.void') ? voidBtn(() => `/payments/${e.id}/void`) : ''])), h('div', { class: 'row' }, h('b', null, T('totalDue'), ': ', money(stm.balance)), h('button', { class: 'btn gold-btn', onclick: (ev) => printNode(T('stmt') + ': ' + stm.customer.name, ev.target.closest('section')) }, '⎙ ', T('printPdf')), h('button', { class: 'btn ghost sm', onclick: () => { S.stmt = null; render(); } }, T('closeBtn')))),
        h('div', { class: 'grid2' }, h('form', { class: 'card', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); await api('POST', sp('/customers'), { name: nm.value, phone: ph.value || undefined, kind: ck.value || undefined, region: cr.value || undefined, ...(cl.value.trim() ? { credit_limit: num(cl.value, (v) => parseDec(v, dec())) } : {}), terms_days: +ct.value || 0, ...(co.value.trim() ? { opening_balance: num(co.value, (v) => parseDec(v, dec())) } : {}) }); await refresh(); }) }, h('h2', null, T('addCust')), h('div', { class: 'grid' }, field(T('name'), nm), field(T('phone'), ph), cd('customer.edit') && field(T('creditLimit'), cl), field(T('termsDays'), ct), cd('customer.edit') && field(T('openingBal'), co), field(T('custKind'), ck), field(T('custRegion'), cr),
            h('datalist', { id: 'dlCustKind' }, [...new Set(S.customers.map((c) => c.kind).filter(Boolean))].map((k) => h('option', { value: k })))), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('add')))),
          S.customers.length ? h('form', { class: 'card', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); if (!pc.value) throw new Error(T('pickCustomer')); await api('POST', sp('/payments'), { customer_id: +pc.value, amount: num(pa.value, (v) => parseDec(v, dec())), method: pm.value }); toast(T('saved')); await refresh(); }) }, h('h2', null, T('pay')), h('div', { class: 'grid' }, field(T('customer'), pc), field(T('amount'), pa), field(T('method'), pm)), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save')))) : null));
    },
    async rep(main) {
      const t = todayIso(), from = h('input', { id: 'rFrom', type: 'date', value: S.repFrom || t.slice(0, 8) + '01' }), to = h('input', { id: 'rTo', type: 'date', value: S.repTo || t }), out = h('div', { class: 'stack' });
      const run = guard(async () => {
        S.repFrom = from.value; S.repTo = to.value; const r = await api('GET', sp(`/summary?from=${from.value}&to=${to.value}`));
        out.replaceChildren(h('div', { class: 'grid' }, stat(T('sales'), money(r.totals.gross)), stat(T('volSold'), vol(r.totals.qty_ml, 0)), stat(T('net'), money(r.totals.net)), stat(T('margin'), money(r.gross_margin)), stat(T('expenses'), money(r.expenses)), stat(T('profit'), money(r.net_profit))),
          r.rows_without_cost > 0 ? h('div', { class: 'note' }, T('noCostWarn', { n: r.rows_without_cost })) : '',
          sec(T('vatH'), h('div', { class: 'grid' }, stat(T('vatOut'), money(r.vat.output)), stat(T('vatIn'), money(r.vat.input)), stat(T('vatDue'), money(r.vat.payable)))),
          h('div', { class: 'grid2' }, sec(T('byFuel'), table([T('fuel'), T('qty') + ` (${uLbl()})`, T('total'), T('margin')], Object.entries(r.by_fuel).map(([id, x]) => [(S.fuels.find(f => f.id === +id) || {}).name || id, volNum(x.qty_ml), money(x.gross), money(x.net - x.cogs)]))),
            sec(T('byDay'), table([T('date'), T('qty') + ` (${uLbl()})`, T('total')], Object.entries(r.by_day).reverse().map(([d, x]) => [fdate(d), volNum(x.qty_ml), money(x.gross)])))));
      });
      const fixed = (v) => (v / Math.pow(10, dec())).toFixed(dec());
      const expSales = guard(async () => { const r = await api('GET', sp(`/sales/export?from=${from.value}&to=${to.value}`)); csv(`sales-${from.value}_${to.value}.csv`, ['id', 'date', 'pump', 'fuel', 'quantity_ml', 'price_e4_per_litre', 'net', 'vat', 'gross', 'type', 'customer'], r.map(x => [x.id, x.business_date, x.pump_name, x.fuel_name, x.quantity_ml, x.price_e4, fixed(x.net), fixed(x.vat), fixed(x.gross), x.pay_type, x.customer_name || ''])); });
      const expExp = guard(async () => { const r = (await api('GET', sp(`/expenses?from=${from.value}&to=${to.value}&limit=200`))).filter(x => !x.voided_at); csv(`expenses-${from.value}_${to.value}.csv`, ['id', 'date', 'category', 'note', 'gross', 'vat'], r.map(x => [x.id, x.business_date, x.category, x.note || '', fixed(x.gross), fixed(x.vat)])); });
      main.append(sec(null, h('div', { class: 'row' }, field(T('from'), from), field(T('to'), to), h('button', { class: 'btn', type: 'button', onclick: run }, T('run')), h('span', { class: 'muted small' }, T('exportH')), h('button', { class: 'btn ghost sm', type: 'button', onclick: expSales }, T('csvSales')), h('button', { class: 'btn ghost sm', type: 'button', onclick: expExp }, T('csvExp')), h('button', { class: 'btn gold-btn', type: 'button', onclick: () => printNode(T('rep') + ' ' + period(from.value, to.value), out) }, '⎙ ', T('printPdf')))), out); await run();
    },
    async setup(main) {
      const canCfg = cd('config.edit'), owner = cd('users.manage'), u = uLbl();
      const mini = (fn, ...kids) => h('form', { class: 'row', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); await fn(); await refresh(); }) }, ...kids, h('button', { class: 'btn', type: 'submit' }, T('add')));
      if (canCfg) {
        const rows = S.fuels.map(f => { const p = h('input', { id: 'pr' + f.id, inputmode: 'decimal', value: priceInput(f.price_e4), 'aria-label': T('price', { u: uLbl() }) + ' — ' + f.name }); return [f.name, p, h('button', { class: 'btn sm', onclick: guard(async () => { if (!await askChecks((flags) => api('PATCH', sp('/fuels/' + f.id), { price_e4: num(p.value, priceE4), ...flags }))) return; toast(T('saved')); await loadBase(); }) }, T('save'))]; });
        const fn = h('input', { id: 'fName' }), fp = h('input', { id: 'fPrice', inputmode: 'decimal' });
        const tn = h('input', { id: 'tName' }), tf = sel('tFuel', S.fuels.map(f => [f.id, f.name])), tc = h('input', { id: 'tCap', inputmode: 'decimal' }), tl = h('input', { id: 'tLvl', inputmode: 'decimal', value: '0' });
        const pn = h('input', { id: 'pName' }), pt = sel('pTank', S.tanks.map(t => [t.id, `${t.name} — ${t.fuel_name}`])), pm = h('input', { id: 'pMeter', inputmode: 'decimal', value: '0' });
        const mp = sel('mPump', S.pumps.map(p => [p.id, p.name])), mv = h('input', { id: 'mVal', inputmode: 'decimal' }), mn = h('input', { id: 'mNote' });
        main.append(sec(T('fuels'), table([T('fuel'), T('sellPrice', { u }), ''], rows), mini(async () => { await api('POST', sp('/fuels'), { name: fn.value, price_e4: fp.value.trim() ? num(fp.value, priceE4) : 0 }); }, field(T('name'), fn), field(T('sellPrice', { u }), fp))),
          h('div', { class: 'grid2' },
            sec(T('tanks'), table([T('tank'), T('fuel'), T('capacity', { u })], S.tanks.map(t => [t.name, t.fuel_name, volNum(t.capacity_ml, 0)])), S.fuels.length ? mini(async () => { await api('POST', sp('/tanks'), { name: tn.value, fuel_id: +tf.value, capacity_ml: num(tc.value, volMl), level_ml: num(tl.value || '0', volMl) }); }, field(T('name'), tn), field(T('fuel'), tf), field(T('capacity', { u }), tc), field(T('level', { u }), tl)) : null),
            sec(T('pumps'), table([T('pump'), T('fuel'), T('meter', { u })], S.pumps.map(p => [p.name, p.fuel_name, volNum(p.meter_ml, 3)])), S.tanks.length ? mini(async () => { await api('POST', sp('/pumps'), { name: pn.value, tank_id: +pt.value, meter_ml: num(pm.value || '0', volMl) }); }, field(T('name'), pn), field(T('tank'), pt), field(T('meter', { u }), pm)) : null,
              S.pumps.length ? h('div', { class: 'sep' }, h('h3', null, T('fixMeter')), h('form', { class: 'row', autocomplete: 'off', onsubmit: guard(async (e) => { e.preventDefault(); await api('POST', sp(`/pumps/${mp.value}/meter`), { meter_ml: num(mv.value, volMl), note: mn.value }); toast(T('saved')); await refresh(); }) }, field(T('pump'), mp), field(T('meter', { u }), mv), field(T('noteReq'), mn), h('button', { class: 'btn ghost', type: 'submit' }, T('save')))) : null)));
      }
      if (owner) {
        const vr = h('input', { id: 'vRate', inputmode: 'decimal', value: String(S.st.vat_bp / 100) }), vi = h('input', { id: 'vIncl', type: 'checkbox', checked: !!S.st.vat_included }), an = h('input', { id: 'aNeg', type: 'checkbox', checked: !!S.st.allow_negative }), rs = h('input', { id: 'reqShift', type: 'checkbox', checked: !!S.st.require_shift });
        main.append(sec(T('station'), h('form', { onsubmit: guard(async (e) => { e.preventDefault(); await api('PATCH', `/api/stations/${S.sid}`, { vat_bp: num(vr.value || '0', (v) => parseDec(v, 2)), vat_included: vi.checked, allow_negative: an.checked, require_shift: rs.checked }); toast(T('saved')); await refresh(); }) },
          h('div', { class: 'grid' }, field(T('vatRate'), vr)), h('label', { class: 'check' }, vi, T('vatIncl')), h('label', { class: 'check' }, an, T('allowNeg')), h('label', { class: 'check' }, rs, T('reqShift')), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T('save'))))));
      }
      if (!canCfg) main.append(sec(null, h('p', { class: 'muted' }, T('noData'))));
    },
    async audit(main) {
      const from = h('input', { type: 'date', value: S.auFrom || '', max: todayIso() }), to = h('input', { type: 'date', value: S.auTo || '', max: todayIso() });
      const origin = sel('auOrigin', [['', T('all')], ['fp', T('auFp')], ['m7', T('auM7')]], S.auOrigin || '');
      const out = h('div', { class: 'stack' }); let offset = 0, rows = [];
      const describe = (x) => { let d = {}; try { d = JSON.parse(x.detail || '{}'); } catch {} const parts = [];
        if (x.action.startsWith('m7.')) {
          if (d.book || d.ref) parts.push([d.book, d.ref].filter(Boolean).join(' ')); if (d.doc_date) parts.push(fdate(d.doc_date)); if (d.amount != null) parts.push(money(d.amount));
          if (d.title) parts.push(d.title); if (d.from || d.to) parts.push(d.from && d.to ? period(d.from, d.to) : (d.from ? fdate(d.from) : '') + (d.to ? fdate(d.to) : '')); if (d.text) parts.push(d.text); if (d.memo) parts.push(d.memo);
          if (d.lines && d.lines.length) parts.push(d.lines.length + ' ' + T('auLines'));
          if (parts.length) return parts.join(' · '); delete d.k; }
        for (const [k, v] of Object.entries(d)) parts.push(`${auKey(k)}: ${auVal(k, v)}`);
        return parts.join(' · '); };
      const label = (x) => D['au.' + x.action] ? T('au.' + x.action) : x.action;
      /* a detail as words: the key's label, money in the currency's format (never the raw minor units), litres, prices and dates as on every screen */
      const MONEY = /^(amount|gross|net|vat|discount|balance|credit_limit|opening_balance|float_amount|expected_cash|counted_cash|variance|value|credit_amount|salary|cogs|total.*|.*_amount)$/;
      const auKey = (k) => (D['auk.' + k] ? T('auk.' + k) : k.replace(/_/g, ' '));
      const auVal = (k, v) => {
        if (v == null) return '—';
        if (Array.isArray(v)) return v.map((x) => (x && typeof x === 'object' ? Object.values(x).join(' ') : auVal(k, x))).join(' → ');
        if (typeof v === 'object') return Object.entries(v).map(([a, b]) => `${auKey(a)} ${auVal(a, b)}`).join('\u060C ');   // Arabic comma
        if (typeof v === 'number' && /_ml$/.test(k)) return vol(v);
        if (typeof v === 'number' && /_e4$/.test(k)) return priceShow(v);
        if (typeof v === 'number' && /_e6$/.test(k)) return String(v / 1e6);
        if (typeof v === 'number' && MONEY.test(k)) return money(v);
        if (typeof v === 'boolean') return T(v ? 'auYes' : 'auNo');
        if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fdate(v);
        if (typeof v === 'string' && D[v]) return T(v);   // pay_type «cash», role «accountant» …
        return String(v);
      };
      const draw = () => out.replaceChildren(table(['#', T('time'), T('name'), '', ''], rows.map(x => [x.id, fdt(x.created_at), x.user_name || '', x.action.startsWith('m7.') ? h('span', null, h('span', { class: 'chip' }, T('auM7Short')), ' ', label(x)) : label(x), h('span', { class: 'muted small' }, describe(x))])),
        rows.length && rows.length % 100 === 0 ? h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: more }, T('loadMore'))) : null);
      const q = () => `/audit?limit=100&offset=${offset}${from.value ? '&from=' + from.value : ''}${to.value ? '&to=' + to.value : ''}${origin.value ? '&origin=' + origin.value : ''}`;
      const run = guard(async () => { S.auFrom = from.value; S.auTo = to.value; S.auOrigin = origin.value; offset = 0; rows = await api('GET', sp(q())); draw(); });
      const more = guard(async () => { offset += 100; rows = rows.concat(await api('GET', sp(q()))); draw(); });
      main.append(sec(T('audit'), h('div', { class: 'row' }, field(T('from'), from), field(T('to'), to), field(T('auOrigin'), origin), h('button', { class: 'btn', onclick: run }, T('run'))), out));
      await run();
    }
  };
  function csv(name, header, rows) { const esc = (v) => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v); const blob = new Blob(['﻿' + [header, ...rows].map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }); const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); }
  /* print a section as an A4 page, or a sale as an 80 mm receipt */
  /* ---------- column auto-fit: numbers, dates, codes and buttons take only the width they need; text columns share the rest ---------- */
  const RE_NUM = /^(?:[A-Z]{3}\s*)?[\s(+\-–−]*[\d٠-٩][\d٠-٩,.\s٬٫]*%?\)?(\s*[A-Z]{3}|\s*(لتر|L|ل|م|د|يوم))?$/;
  const RE_DATE = /^(\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}|\d{1,2}\s+\S+\s+\d{4}|\d{1,2}\s+\S+?،?)(،?\s+\d{1,2}:\d{2}(:\d{2})?(\s*[صمAP]M?)?)?$/;
  function fitTable(t) {
    if (t.dataset.fit === 'off' || t.closest('.classic,.receipt') || t.querySelector('colgroup') || t.classList.contains('tree') || t.querySelector('tbody input, tbody select, tbody textarea')) return;
    const rows = [...t.rows]; if (!rows.length) return;
    /* real column of every cell, honouring rowspan and colspan */
    const pos = new Map(); { const taken = []; rows.forEach((r, ri) => { let ci = 0; for (const c of r.cells) { while (taken[ri] && taken[ri][ci]) ci++; pos.set(c, ci);
      for (let dr = 0; dr < (c.rowSpan || 1); dr++) for (let dc = 0; dc < (c.colSpan || 1); dc++) { (taken[ri + dr] ||= [])[ci + dc] = true; } ci += c.colSpan || 1; } }); }
    const cellsAt = (r) => [...r.cells].map(c => [pos.get(c), c]);
    const ncol = Math.max(...[...pos.entries()].map(([c, i]) => i + (c.colSpan || 1))); if (ncol < 2) return;
    const stats = Array.from({ length: ncol }, () => ({ n: 0, num: 0, tight: 0, act: 0, len: 0, max: 0, date: 0 }));
    for (const r of rows) {
      if (r.parentElement && r.parentElement.tagName === 'THEAD') continue;
      for (const [i, c] of cellsAt(r)) {
        if ((c.colSpan || 1) > 1) continue;
        const txt = c.textContent.replace(/\s+/g, ' ').trim(); const st = stats[i];
        if (c.querySelector('button,a.btn,select,input')) { if (!txt || c.querySelectorAll('button,a.btn').length) { st.act++; st.n++; } continue; }
        if (!txt || txt === '—' || txt === '-') continue;
        st.n++; st.len += txt.length; st.max = Math.max(st.max, txt.length);
        if (RE_NUM.test(txt)) st.num++; else if (RE_DATE.test(txt) || (!/\s/.test(txt) && txt.length <= 14)) { st.tight++; if (RE_DATE.test(txt)) st.date++; }
      }
    }
    const kind = stats.map(st => !st.n ? 'tight' : st.act / st.n >= .6 ? 'act' : st.num / st.n >= .8 ? 'num' : (st.num + st.tight) / st.n >= .8 && st.max <= 24 ? 'tight' : (st.len / st.n > 28 || st.max > 60) ? 'wide' : 'text');
    if (!kind.some(k => k === 'text' || k === 'wide')) { const i = kind.indexOf('tight'); if (i >= 0) kind[i] = 'text'; }   // someone has to take the spare width
    const nnum = kind.filter(k => k === 'num').length;
    t.classList.add('fit'); t.classList.toggle('dense', nnum >= 6 || ncol >= 10);
    if ((nnum >= 6 && ncol >= 8) || ncol >= 11) t.dataset.wide = '1'; else delete t.dataset.wide;
    for (const r of rows) for (const [i, c] of cellsAt(r)) {
      if ((c.colSpan || 1) > 1) continue;
      c.classList.remove('f-num', 'f-tight', 'f-act', 'f-wide', 'f-text', 'f-date'); c.classList.add('f-' + kind[i]);
      if (kind[i] === 'tight' && stats[i].date / (stats[i].n || 1) >= .8) c.classList.add('f-date');   // a date never breaks over two lines
      if (kind[i] === 'num' && c.tagName === 'TD') c.classList.add('num');
      if (kind[i] === 'num' && c.tagName === 'TH') c.classList.add('num');
    }
    t.dataset.fitRows = String(rows.length);
    t.classList.remove('squeeze', 'squeeze2');
    return true;
  }
  /* still wider than its box on screen: tighten, then let text columns give up their minimum width.
     Done for all the tables of a screen together: every check reads the layout, and reading it after a change forces the browser
     to lay the page out again. Table by table that was up to 3 full layouts per table (100 journal cards = 300 layouts); in
     three rounds it is at most 3 layouts for the whole screen. Each table still gets the same classes. */
  function squeezeTables(list) {
    let left = list.filter(t => { const w = t.parentElement; return w && t.offsetParent && w.clientWidth; });
    for (const cls of ['dense', 'squeeze', 'squeeze2']) {
      if (!left.length) return;
      const over = left.filter(t => t.scrollWidth > t.parentElement.clientWidth + 1);   // reads only: one layout for the whole round
      over.forEach(t => t.classList.add(cls));                                           // writes only
      left = over;
    }
  }
  /* phones: a wide table (5 columns or more, no fields to type in) reads as cards — one card a row, «column: value» lines —
     so amounts are never off the side of the screen. Each cell is labelled with its column title here; app.css does the
     rest under 600 px (screen only: paper and wide screens keep the table). Cells spanning columns keep no label. */
  /* 0.63: a column title may carry data-card: «title» = that cell heads the card (the name, in bold, without a label);
     «skip» = not a line of the card (a row counter means nothing on a card). Only single-column cells take the role. */
  function cardify(t) {
    if (t.dataset.cardRows === String(t.rows.length) || t.closest('#print, .tw-print, .modal') || !t.tHead) return;
    const head = t.tHead.rows[t.tHead.rows.length - 1]; if (!head) return;
    const titles = [], roles = []; let ci = 0;
    for (const c of head.cells) { for (let k = 0; k < (c.colSpan || 1); k++) { titles[ci + k] = k ? '' : c.textContent.replace(/\s+/g, ' ').trim(); roles[ci + k] = k ? '' : (c.dataset.card || ''); } ci += c.colSpan || 1; }
    if (titles.length < 5 || t.querySelector('tbody input, tbody select, tbody textarea')) { delete t.dataset.cards; return; }
    const taken = [];
    [...t.tBodies, ...(t.tFoot ? [t.tFoot] : [])].forEach(sec => [...sec.rows].forEach((r) => { const ri = r.rowIndex; let c = 0;
      r.classList.toggle('card-cont', !!(taken[ri] && taken[ri][0]));   // a line under a spanning cell (the rest of one journal entry) joins the card above
      for (const cell of r.cells) { while (taken[ri] && taken[ri][c]) c++;
        for (let dr = 0; dr < (cell.rowSpan || 1); dr++) for (let dc = 0; dc < (cell.colSpan || 1); dc++) (taken[ri + dr] ||= [])[c + dc] = true;
        const one = (cell.colSpan || 1) === 1;
        if (one && roles[c]) cell.dataset.card = roles[c]; else delete cell.dataset.card;
        if (one && titles[c] && roles[c] !== 'title') cell.dataset.label = titles[c]; else delete cell.dataset.label;
        cell.toggleAttribute('data-blank', !cell.textContent.trim() && !cell.querySelector('button, a, input, select, img, svg')); c += cell.colSpan || 1; } }));
    t.dataset.cards = '1'; t.dataset.cardRows = String(t.rows.length);
  }
  function fitTables(root) {
    const done = [];
    (root || document).querySelectorAll('table').forEach(t => { if ((t.dataset.fitRows !== String(t.rows.length) || !t.classList.contains('fit')) && fitTable(t)) done.push(t); });
    (root || document).querySelectorAll('.tw > table').forEach(cardify);
    squeezeTables(done);
    /* a printed page whose table is too wide for portrait turns to landscape */
    if (root && root.id === 'print' && root.firstElementChild) root.firstElementChild.classList.toggle('landscape', !!root.querySelector('table[data-wide]'));
  }
  let fitQueued = false;
  new MutationObserver((list) => { for (const r of list) if (r.target.tagName === 'TBODY' && r.target.isConnected && r.addedNodes.length < 200) r.addedNodes.forEach(n => { if (n.tagName === 'TR') n.classList.add('row-in'); });
    if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitTables(document.getElementById('main') || document); document.querySelectorAll('.modal').forEach(m => fitTables(m)); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  let rsz = 0; window.addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => { document.querySelectorAll('#main table.fit').forEach(t => { delete t.dataset.fitRows; }); fitTables(document.getElementById('main')); }, 200); });
  /* print a section as an A4 page (same official layout as every other document), or a sale as an 80 mm receipt */
  function printNode(title, node, receipt = false) {
    let box = document.getElementById('print'); if (!box) { box = h('div', { id: 'print' }); document.body.append(box); }
    const clone = node.cloneNode(true); clone.querySelectorAll('button,input,select,.noprint,.row:empty').forEach(e => e.remove());
    if (receipt) {
      box.replaceChildren(h('div', { class: 'ph' }, h('div', null, h('b', null, S.st ? S.st.name : 'FuelPro'), h('div', null, title)), h('div', { class: 'small' }, fdt(new Date().toISOString().slice(0, 19).replace('T', ' ')))), clone);
      document.body.classList.add('printing', 'receipt');
    } else {
      clone.querySelectorAll('.tw').forEach(w => { w.classList.remove('tw'); w.classList.add('tw-print'); });
      clone.querySelectorAll('table').forEach(t => { t.classList.add('stmt'); if (!t.closest('.tw-print')) { const w = h('div', { class: 'tw-print' }); t.replaceWith(w); w.append(t); } });
      clone.querySelectorAll('.card,.stat').forEach(c => c.classList.add('pcard'));
      const foot = h('div', { class: 'pf' }, h('span', null, (S.brand && S.brand.footer) || ''), h('span', null, T('printedOn'), ': ', fdt(new Date().toISOString().slice(0, 19).replace('T', ' ')), S.user ? ' · ' + S.user.name : ''));
      if (window.FP.P2) return window.FP.P2.legacy(title, h('div', { class: 'a4 xdoc' }, window.FP.letterhead ? window.FP.letterhead(title) : null, clone));   // 0.32 print kit
      box.replaceChildren(h('div', { class: 'a4 xdoc' }, window.FP.letterhead ? window.FP.letterhead(title) : h('h2', null, title), clone, foot));
      document.body.classList.add('printing', 'doc');
    }
    fitTables(box);
    const old = document.title; if (!receipt) document.title = title;
    const done = () => { document.body.classList.remove('printing', 'receipt', 'doc'); document.title = old; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); window.print(); setTimeout(done, 1500);
  }
  function printReceipt(s) {
    if (window.FP && window.FP.P2) return window.FP.P2.receipt(s);   // 0.32 print kit (thermal 80/58 mm)
    const r = h('div', null, h('table', null, h('tbody', null,
      [[T('receiptNo'), '#' + s.id], [T('time'), fdt(s.created_at)], [T('pump'), s.pump_name], [T('fuel'), s.fuel_name], [T('qty'), vol(s.quantity_ml, 3)], [T('price', { u: uLbl() }), priceShow(s.price_e4)],
        ...(s.vat ? [[T('net'), money(s.net)], [T('vat'), money(s.vat)]] : []), [T('total'), money(s.gross)], [T('payType'), T(s.pay_type) + (s.customer_name ? ' · ' + s.customer_name : '')]]
        .map(([k, v]) => h('tr', null, h('td', null, k), h('td', { class: 'num' }, h('b', null, v)))))), s.voided_at ? h('p', null, h('b', null, T('voided'))) : null, h('p', { class: 'small' }, T('thanks')));
    printNode(T('receipt'), r, true);
  }
  const priceFree = (ml) => String(+(ml / U().ml).toFixed(3));   // plain decimal for an input box (locale-independent)
  const voidBtn = (path) => h('button', { class: 'btn danger sm', onclick: () => askReason(guard(async (r) => { await api('POST', sp(path()), { reason: r }); await refresh(); })) }, T('void'));

  async function salesList(box) {
    const day = h('input', { id: 'salesDate', type: 'date', value: S.salesDate, max: todayIso(), onchange: (e) => { if (e.target.value) { S.salesDate = e.target.value; render(); } } });
    const rows = await api('GET', sp(`/sales?date=${S.salesDate}&limit=200`)); const live = rows.filter(r => !r.voided_at);
    box.replaceChildren(h('div', { class: 'row' }, h('h2', null, T('sales') + ' — ' + fdate(S.salesDate)), field(T('date'), day)),
      rows.length ? table([T('time'), T('pump'), T('fuel'), T('qty') + ` (${uLbl()})`, T('price', { u: uLbl() }), T('vat'), T('total'), T('payType'), ''], rows.map(s => [ftime(s.created_at), s.pump_name, s.fuel_name, volNum(s.quantity_ml), priceShow(s.price_e4), money(s.vat),
        s.voided_at ? h('span', { class: 'struck' }, money(s.gross)) : h('b', null, money(s.gross), s.discount ? h('small', { class: 'muted' }, ' (' + T('discount') + ' ' + money(s.discount) + ')') : ''), s.voided_at ? h('span', { class: 'muted' }, T('voided')) : h('span', { class: 'pill ' + s.pay_type }, T(s.pay_type) + (s.customer_name ? ' · ' + s.customer_name : '')), h('div', { class: 'row' }, h('button', { class: 'btn ghost sm', onclick: () => printReceipt(s) }, T('receipt')),
        !s.voided_at && s.pay_type === 'credit' && s.customer_id && window.FP.sendMsg ? h('button', { class: 'btn ghost sm wa-mini', title: T('msgCustomer'), 'aria-label': T('msgCustomer'), onclick: () => window.FP.sendMsg('sale', s.id) }, window.FP.waIcon()) : '',
        !s.voided_at && cd('sale.void') ? voidBtn(() => `/sales/${s.id}/void`) : '')]))
        : empty(T('emptySales'), T('emptySalesHint'), h('button', { class: 'btn ghost', type: 'button', onclick: () => { const f = document.getElementById('sClose'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } } }, T('toSaleForm'))),
      rows.length ? h('p', { class: 'hint' }, T('total'), ': ', h('b', null, money(live.reduce((a, r) => a + r.gross, 0))), ' · ', vol(live.reduce((a, r) => a + r.quantity_ml, 0))) : '');
  }

  const resetFromHash = () => {
    const m = /^#reset=([A-Za-z0-9_-]{43})$/.exec(location.hash); if (!m) return false;
    history.replaceState(null, '', location.pathname);   // drop the token from the address bar and history
    authScreen('reset', { token: m[1] }); return true;
  };
  window.addEventListener('hashchange', resetFromHash);
  window.addEventListener('hashchange', () => { const m = /^#([a-z]+)$/.exec(location.hash); if (m && S.user && VIEWS[m[1]] && m[1] !== S.tab) {
    if (KB.dirty && !confirm(T('unsavedQ'))) { history.replaceState(null, '', '#' + S.tab); return; }
    KB.dirty = null; S.tab = m[1]; render(); } });
  /* ---------- keyboard and dialogs (help: «?» or the menu → «Keyboard shortcuts») ----------
     Ctrl+S save · Ctrl+P print · Esc close · / search · Alt+N new entry · Enter next field · ? this list.
     Dialogs: role=dialog, the first field takes the focus, Tab stays inside, Esc closes, the focus returns where it was.
     A form with typed, unsaved entries asks before the screen is left. Display only: nothing here talks to the server. */
  const KB = { dirty: null };
  {
    const shown = (el) => !!el && el.offsetParent !== null && !el.closest('[hidden]');
    const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    const FIELD = 'input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled])';
    const focusables = (box) => [...box.querySelectorAll('a[href],button:not([disabled]),' + FIELD + ',[tabindex]:not([tabindex="-1"])')].filter(shown);
    const topModal = () => { const ms = [...document.querySelectorAll('.modal')].filter(m => m.isConnected); return ms[ms.length - 1] || null; };
    const scope = () => topModal() || document.getElementById('main');
    const saveForm = (box) => { const a = document.activeElement, f = (a && a.closest && a.closest('form')) || [...box.querySelectorAll('form')].find(x => shown(x) && x.querySelector('[type=submit],button:not([type])'));
      return f && shown(f) ? f : null; };
    const printBtn = (box) => [...box.querySelectorAll('button')].filter(shown).find(b => { const t = b.textContent.trim(); return t.startsWith('⎙') || t === T('print') || b.dataset.print != null; });
    function closeTop(m) {
      if (m.dataset.lock) return;
      const words = [T('closeBtn'), T('cancel'), D.cancel2 ? T('cancel2') : ''].filter(Boolean);
      const b = [...m.querySelectorAll('button')].filter(shown).find(x => words.includes(x.textContent.trim()));
      if (b) b.click(); else m.remove();
    }
    function help() {
      const rows = [['Ctrl + K', 'kbJump'], ['Ctrl + S', 'kbSave'], ['Ctrl + P', 'kbPrint'], ['Esc', 'kbClose'], ['/', 'kbSearch'], ['Alt + N', 'kbNew'], ['Enter', 'kbNext'], ['?', 'kbHelp']];
      modal(T('kb'), h('div', { class: 'tw' }, h('table', { 'data-fit': 'off' }, h('thead', null, h('tr', null, h('th', null, T('kbKey')), h('th', null, T('kbDoes')))),
        h('tbody', null, rows.map(([k, d]) => h('tr', null, h('td', null, h('kbd', { dir: 'ltr' }, k)), h('td', null, T(d))))))));
    }
    KB.help = help;
    /* dialogs: label, first field, focus back on close */
    new MutationObserver((list) => {
      for (const r of list) {
        for (const n of r.addedNodes) if (n.nodeType === 1 && n.classList.contains('modal')) {
          n.__back = document.activeElement; n.setAttribute('role', 'dialog'); n.setAttribute('aria-modal', 'true');
          const t = n.querySelector('h2'); if (t) { t.id = t.id || 'dlg' + Math.random().toString(36).slice(2, 8); n.setAttribute('aria-labelledby', t.id); }
          requestAnimationFrame(() => { if (n.contains(document.activeElement)) return; const f = [...n.querySelectorAll(FIELD)].find(shown) || focusables(n)[0]; if (f) f.focus({ preventScroll: true }); });
        }
        for (const n of r.removedNodes) if (n.nodeType === 1 && n.classList.contains('modal') && n.__back && n.__back.isConnected && !topModal()) n.__back.focus({ preventScroll: true });
      }
    }).observe(document.body, { childList: true });
    /* unsaved entries: typed by the person into a form of the screen (not search boxes), forgotten once the form is sent */
    document.addEventListener('input', (e) => { const i = e.target; if (!e.isTrusted || !i || !i.closest) return; const f = i.closest('#main form'); if (f && i.type !== 'search') KB.dirty = f; }, true);
    document.addEventListener('submit', (e) => { if (KB.dirty === e.target) KB.dirty = null; }, true);
    addEventListener('beforeunload', (e) => { if (KB.dirty && KB.dirty.isConnected) { e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('keydown', (e) => {
      const a = document.activeElement, m = topModal(), ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') { if (m) { e.preventDefault(); closeTop(m); return; } const sd = document.querySelector('.side.open'); if (sd) { e.preventDefault(); const sc = document.querySelector('.scrim'); if (sc) sc.click(); } return; }
      if (e.key === 'Tab' && m) { const fs = focusables(m); if (!fs.length) return; const i = fs.indexOf(a);
        if (e.shiftKey && (i <= 0)) { e.preventDefault(); fs[fs.length - 1].focus(); } else if (!e.shiftKey && (i === fs.length - 1 || i < 0)) { e.preventDefault(); fs[0].focus(); } return; }
      /* 0.63: Ctrl+K from anywhere, a field included (Chrome would put the focus in its address bar): the quick jump */
      if (ctrl && !e.altKey && !e.shiftKey && (e.code === 'KeyK' || e.key === 'k' || e.key === 'K')) { if (!m && S.user && document.querySelector('.top')) { e.preventDefault(); quickJump(); } return; }
      if (ctrl && !e.altKey && (e.code === 'KeyS' || e.key === 's')) { const f = saveForm(scope() || document); e.preventDefault(); if (f) f.requestSubmit(); return; }
      if (ctrl && !e.altKey && (e.code === 'KeyP' || e.key === 'p')) { const b = printBtn(scope() || document); if (b) { e.preventDefault(); b.click(); } return; }
      if (e.altKey && !ctrl && e.code === 'KeyN') { const f = [...(scope() || document).querySelectorAll('form')].filter(shown).map(x => [...x.querySelectorAll(FIELD)].find(shown)).find(Boolean); if (f) { e.preventDefault(); f.focus(); } return; }
      if (typing(a) && e.key === 'Enter' && !ctrl && !e.altKey && !e.shiftKey && a.tagName === 'INPUT' && !/^(search|submit|button|checkbox|radio|file)$/.test(a.type) && a.form) {
        const fs = [...a.form.querySelectorAll(FIELD)].filter(x => shown(x) && x.type !== 'checkbox' && x.type !== 'radio'); const i = fs.indexOf(a);
        if (i >= 0 && i < fs.length - 1) { e.preventDefault(); fs[i + 1].focus(); if (fs[i + 1].select && fs[i + 1].tagName === 'INPUT') fs[i + 1].select(); }
        return;
      }
      if (typing(a) || ctrl || e.altKey) return;
      if (e.key === '/' && !m) { const q = [...document.querySelectorAll('#main input[type=search]')].find(shown) || [...document.querySelectorAll('#main input')].find(x => shown(x) && /search|\u0628\u062d\u062b/i.test(x.placeholder || '')); if (q) { e.preventDefault(); q.focus(); } return; }
      if ((e.key === '?' || e.key === '\u061f') && !m && S.user) { e.preventDefault(); help(); }
    });
  }
  /* erp.js calls boot() before the later scripts (books-ui, more-ui, …) have registered their screens. If the server answered
     first, the menu lacked those screens and a link such as #jbook fell back to the dashboard. The session is fetched at once,
     but the first screen waits until every app script has run (page: DOMContentLoaded; Artifact page: its loader's event). */
  const scriptsReady = () => new Promise((ok) => {
    if (window.__FP_APP_FILES && !window.__FP_APP_LOADED) { addEventListener('fp:app-loaded', ok, { once: true }); setTimeout(ok, 5000); return; }
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', ok, { once: true }); return; }
    ok();
  });
  async function boot() {
    applyPrefs();
    if (resetFromHash()) return;
    const m = /^#([a-z]+)$/.exec(location.hash); if (m) S.tab = m[1];
    const ready = scriptsReady();
    try { await loadBase(); await ready; S.user && S.sid ? render() : authScreen(); }
    catch (e) { await ready; authScreen('login', e && e.code === 'NETWORK' ? { notice: e.message } : {}); }
  }
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('button.btn, .iconbtn'); if (!b || calm()) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), sp2 = document.createElement('span'); sp2.className = 'ripple';
    sp2.style.width = sp2.style.height = d + 'px'; sp2.style.left = (e.clientX - r.left - d / 2) + 'px'; sp2.style.top = (e.clientY - r.top - d / 2) + 'px';
    if (getComputedStyle(b).position === 'static') b.style.position = 'relative'; b.style.overflow = 'hidden'; b.append(sp2); setTimeout(() => sp2.remove(), 650);
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
  /* shared toolkit for the ERP views in erp.js (which calls FP.boot() once it has registered its views) */
  var F_STMT = (...a) => window.FP.partyStatement && window.FP.partyStatement(...a);
  /* a memo the server wrote as a bare category code («other», «maint», «rent»…) reads as its word (display only) */
  const memoText = (m) => { const t = String(m ?? '').trim(), k = 'cat.' + t; if (D[k]) return T(k);
    return t.replace(/^Void:\s*/, () => (window.FP_I18N && window.FP_I18N['p2.void'] ? T('p2.void') : 'VOID') + ': ');   // «Void: reason» written by the server when a document is voided
  };
  /** A date range as words: «من … إلى …» (an arrow would point backwards in Arabic); `f` formats each date (default: the screen's date format). */
  const period = (from, to, f = fdate) => `${T('from')} ${f(from)} ${T('to')} ${f(to)}`;
  window.FP = { h, T, D, P, S, api, paperCheck, askChecks, period, sp, guard, toast, field, sel, table, stat, sec, modal, askReason, voidBtn, refresh, render, loadBase, cd, money, vol, volNum, volMl, parseDec, dec, memoText,
    fdate, fdt, ftime, todayIso, num, volFree: (ml) => priceFree(ml), priceShow, priceE4, uLbl, nfmt, dtf, csv, printNode, fitTables, icon, VIEWS, boot, countUp, statN, tankViz, animateIn, empty, announce };
})();
