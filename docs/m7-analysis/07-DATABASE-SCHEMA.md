# 07 — مخطط قاعدة البيانات

## مصادر المعلومات
| المصدر | ما أعطاه | طريقة القراءة |
|---|---|---|
| **ملف التصدير `C:\GAS\M6-03-01-0026.DMP`** (Oracle `exp` V11.02.00، أُخذ في 2026-01-03، 9.9 MB)، ومثله `A6-03-01-0026.DMP` للمقارنة | **DDL كامل:** الجداول، الأعمدة بأنواعها الدقيقة، PK/FK/UNIQUE، الفهارس، Views، المحفزات، الإجراءات والدوال والحزم، Sequences | `tools/extract-ddl.js`: قراءة بايتات الملف فقط. يبدأ عند كلمات DDL ولا ينسخ بيانات الصفوف، ويحجب أي اعتماد. **لم يُشغَّل `imp` ولم يُتصل بأي قاعدة** |
| نسخة SQLite المحلية (`FuelPro\data\m7-source-archive.sqlite`، readOnly) | أعداد الصفوف، والقيم المرجعية | قراءة فقط |
| قاعدة Oracle الحية | — | 🔒 لم يُتصل بها |

المخرجات في `data/`:
- `ora_tables.csv` (278) و`ora_columns.csv` (3,628)
- `ora_constraints.csv` (460) و`ora_indexes.csv` (252)
- `ora_views.csv` (16)
- `ora_triggers.csv` + `ora_triggers_source.sql` (30)
- `ora_programs.csv` + `ora_programs_source.sql` (46)
- `ora_sequences.csv` (9)

النص الخام كاملاً في `evidence/ddl-M6/ddl_raw.sql`.

## 1. الأرقام ✅
| الكائن | العدد | ملاحظة |
|---|---|---|
| الجداول | **278** | 251 منها في نسخة SQLite. 28 جدولاً لم ينقلها محوّل FuelPro، أهمها: `POI_SEL` (نقاط البيع)، `PRIVLAGE` (أسماء الصلاحيات)، `PAY_KIN` و`ORD_KIN`، `REF_MOV`، `SEQ_MAK`/`SEQ_TYP`، `REP_MNU_*`، `SHIP_ORD_*` |
| الأعمدة | 3,628 | بأنواع Oracle الدقيقة، مثل `NUMBER(10,0)` و`VARCHAR2(150 CHAR)` و`DATE` |
| PRIMARY KEY | 205 | معظمها باسم `<TABLE>_BRW_P1` (نمط توليد آلي من أداة تصميم) |
| UNIQUE | 15 | مثل `ACCOUNT.ACNO` و`ENTRY(ENID,BKID)` |
| FOREIGN KEY | 240 | **225 منها `ENABLE NOVALIDATE`:** القيد مفعّل للإدخال الجديد، والبيانات القديمة لم يُتحقق منها |
| CHECK صريح | 0 | قواعد التحقق في المحفزات والشاشات |
| الفهارس | 252 | 211 فريدة، و40 عادية (+1 مكرر) |
| Views | 16 | منها 12 نسخة `*_BAK` لجداول أساسية، و`AC_DAY2` و`TDVIEW` و`MOV_CHK`/`MOV_CHK2` |
| محفزات قاعدة البيانات | 30 (من 39 سجل محفز في الملف) | التفصيل في §4 |
| إجراءات / دوال / حزم | 8 / 30 / 4 مواصفات + 4 أجسام | التفصيل في §5 |
| Sequences | 9 | `CPY_SEQ` (نسخ التعديل، وصل إلى 13,125)، `ADD_ACCOUNT`، `DI_DNOSEQ`، والباقي لأدوات Oracle. ترقيم المستندات **ليس** بـSequence بل بجدول `SYS_REF` ودالة `SYS_REF_NO` |
| إصدار أداة التصدير | `EXPORT:V11.02.00` | 🟡 قاعدة البيانات Oracle **11g Release 2** على الأرجح (أداة `exp` تكون عادة بإصدار الخادم نفسه). هذا يصحح التقدير السابق (8.1) |

## 2. المفاتيح الأساسية للجداول المحورية ✅
| الجدول | المفتاح الأساسي | UNIQUE |
|---|---|---|
| `ACCOUNT` | ACID | ACNO |
| `ENTRY` | (BKID, ENID) | (ENID, BKID) |
| `ACC_MOV` | (AMID, BKID, ENID) | — |
| `BIL_MAS` | (BKID, BMID) | — |
| `STO_MOV_M` | (SMKID, SMMID) | — |
| `CUSTOMERS` | CUID | — |
| `MACHINE` | MAID | — |
| `MAC_MOV_M` / `MAC_MOV_D` | MMMID / (MMMID, MMDID) | — |
| `MAC_BIL_M` / `MAC_BIL_D` | MBMID / (MBMID, MBDID) | — |

## 3. المفاتيح الأجنبية (أمثلة مؤكدة) ✅
| الجدول | العمود ← الجدول الأب |
|---|---|
| `ACC_MOV` | (BKID, ENID) ← `ENTRY`؛ ACID ← `ACCOUNT`؛ AMCR ← `SYS_CUR`؛ CIID ← `COS_INF` |
| `ENTRY` | BKID ← `BON_KIN`؛ ACID ← `ACCOUNT`؛ **SCID ← `SYS_CAS` (الصندوق، لا العملة)**؛ **ENCR ← `SYS_CUR` (العملة)**؛ SBID ← `SYS_BAN`؛ PKID ← `PAY_KIN` (طريقة الدفع)؛ SUID ← `SYS_USR` |
| `BIL_MAS` | BKID ← `BIL_KIN`؛ ACID و ACIDS ← `ACCOUNT`؛ SIID ← `STO_INF`؛ SCID ← `SYS_CUR`؛ BMCID ← `SYS_CAS`؛ BMBID ← `SYS_BAN`؛ PKID ← `PAY_KIN`؛ SUID و USAP ← `SYS_USR` |
| `STO_MOV_M` | SMKID ← `STO_MOV_K`؛ SIID ← `STO_INF`؛ ACID ← `ACCOUNT`؛ SCID ← `SYS_CUR` |
| `ACCOUNT` | ATID ← `ACC_TYP`؛ AKID ← `ACC_KIN`؛ AGID ← `ACC_GRO`؛ OKID ← `ORD_KIN`؛ SCID ← `SYS_CUR` |
| `MACHINE` | SIID ← `STO_INF`؛ ACID ← `ACCOUNT`؛ BAR_COD ← `UNI_CHG` (باركود الصنف/الوحدة) |
| `MAC_MOV_D` | MMMID ← `MAC_MOV_M` |
| `MAC_MOV_M` / `MAC_BIL_M` | SCID ← `SYS_CUR`؛ SUID ← `SYS_USR` |

**أكثر الجداول الآباء ارتباطاً:** `SYS_USR` (30)، `SYS_CUR` (26)، `ACCOUNT` (23)، `STO_INF` (10)، `COS_INF` (8).

### فجوات تكامل في جداول المحطة ✅ (غياب قيد = حقيقة مؤكدة من DDL)
| العلاقة المنطقية | قيد FK؟ |
|---|---|
| `MAC_BIL_D.MBMID` ← `MAC_BIL_M` | ❌ لا يوجد |
| `MAC_BIL_D.ACID` ← `ACCOUNT` (عميل الآجل) | ❌ لا يوجد |
| `MAC_MOV_D.MAID` ← `MACHINE` | ❌ لا يوجد |
| `MAC_MOV_D.MBMID` ← `MAC_BIL_M` | ❌ لا يوجد |
| `MAC_BIL_M.ENID` ← `ENTRY` / `MAC_BIL_M.SIID` ← `STO_INF` | ❌ لا يوجد |

الربط في وحدة المحطة تحميه الشاشات وحدها. تعديل مباشر في القاعدة، أو حذف من شاشة صيانة، قد يترك أسطر آجل يتيمة أو قراءات مربوطة بفاتورة غير موجودة. يلزم فحص ذلك عند الترحيل إلى نظام جديد.

## 4. محفزات قاعدة البيانات (30) ✅ (المصدر الكامل في `data/ora_triggers_source.sql`)
| المحفز | الجدول / الحدث | ما يفعله |
|---|---|---|
| `TRIG_AC_M` | `ACC_MOV` قبل INSERT/UPDATE | يمنع الحركة على حساب رئيسي (`ATID=1`) أو حساب غير موجود. يرفض المبالغ السالبة، والمدين والدائن معاً، والمدين = الدائن (عدا تقييم العملات `BKID=24`). **يضبط `AMTY`: `AMDA>0` ← 1، `AMMD>0` ← 2**، ويحسب سعر الصرف `SCER` إن غاب |
| `TRIG_ENT_B` | `ENTRY` بعد INSERT/UPDATE | **إذا `ENST=1` يتحقق من توازن السند:** Σ(AMEQ × [AMTY=1: +1، AMTY=2: −1]) = 0، وإلا «السند غير متزن» |
| `TRIG_ENT` | `ENTRY` قبل INSERT/UPDATE | يرفض المبالغ السالبة وغياب التاريخ. يضيف وقت الإدخال الفعلي إلى التاريخ لأنواع معينة، ويضبط `ENCC=2` افتراضياً |
| `TRIG_CPYST` | `ENTRY` بعد INSERT/UPDATE | يزامن حالة نسخة التعديل في `ENTRY_CPY.CPYST`: نهائي ← 9، ومؤقت ← 8 |
| `NW_ENNO` | `ENTRY_CPY` قبل INSERT/UPDATE | يولد رقماً يدوياً تسلسلياً `ENNO` لكل نوع سند حسب إعداد `SYS_SET` (SQL ديناميكي) |
| `TRIG_BIL` | `BIL_MAS` | `BMNO` = `BMID` افتراضياً. يرفض المبالغ السالبة (عدا التسوية `BKID=26`) وغياب التاريخ. يضيف وقت الإدخال |
| `TRIG_STO_M` | `STO_MOV_M` | يرفض المبالغ السالبة (عدا `SMKID=7`) وغياب التاريخ، ويضيف الوقت |
| `TRIG_STO` | `STO_MAS` قبل INSERT/UPDATE | **يمنع الرصيد المخزني السالب** («الاجراء سيجعل الكمية المخزنية سالبة للصنف…»)، ويمنع أن تتجاوز الكمية المحجوزة `SMHO` الرصيد `SMNO` |
| `TRIG_DEL_ST` | `STO_MAS` قبل DELETE | لا يُحذف صنف من مخزن وفيه كمية |
| `TRIG_KIN_INF` + `TRG_KIN_INF_ARC` | `KIN_INF` (التسعيرة) | يحسب أسعار البيع من التكلفة بنسب الربح `KICH1..3` حسب إعداد `CHK_CHG_PRI_F`، ويؤرشف كل تعديل في `KIN_INF_ARC` |
| `TRIG_INS_AC` / `TRIG_UPD_AC` / `TRIG_DEL_AC` | `ACCOUNT` | عدد خانات الحساب = خانات إخوته؛ الرقم لا يكون فارغاً ولا يُعدَّل؛ الحسابات الجذرية 1–4 لا تُحذف |
| `TRIG_DEL_USR` / `TRIG_INS_USR` / `TRIG_UPD_USR` / `TRIG_DEL_PRI` / `TRIG_PRI` | `SYS_USR` و`USE_PRI` و`PRIVLAGE` | حماية المستخدمين والصلاحيات الأساسية |
| `TRIG_SET` و`TRIG_SYS_OWN` و`TRIG_SYS_NOTE` و`TRIG_STO_K` و`TRIG_BIL_K` و`TRIG_BON_K` و`TRIG_ACC_KIN` و`TRIG_ACC_TYP` و`TRIG_PAY_KIN` و`TRIG_PRD_KIN` | جداول الإعداد | «لا يمكن حذف او تعديل البيانات لانها من اساسيات النظام» |

9 من سجلات المحفزات الـ39 لم تُفكَّك بالكامل (تبقى في `ddl_raw.sql`). ❔ هل هي نسخ مكررة أم محفزات إضافية؟ يحتاج مراجعة يدوية للنص الخام.

## 5. الإجراءات والدوال والحزم (46) ✅ (المصدر في `data/ora_programs_source.sql`)
| المجموعة | الأمثلة | الوظيفة |
|---|---|---|
| الترقيم | `SYS_REF_NO` (182 سطراً)، `SYS_REF_F`، `GET_RCOND`، `GET_CON1`، `GET_BIL_CON`، `GET_BIL_ON` | توليد أرقام المستندات من `SYS_REF`/`REF_MOV` حسب النوع والمستخدم والمركز والعملة |
| فترات الإقفال | `CHK_DAT_F1` (165 سطراً)، `G_MX_YAID` | **قفل الفترات:** `YEAR_ACC.LA_CL1/2/3` = تاريخ آخر إقفال متاجرة / أرباح وخسائر / ميزانية. أي حركة بتاريخ أقدم من تاريخ الإقفال المناسب تُرفض (ترجع 2) |
| الأرصدة | `FINAL_BAL` و`FINAL_BAL_SAV` و`FINAL_SAV_BAL` و`FINAL_BAL_BAK` | رصيد حساب حتى تاريخ من `ACC_MOV` |
| التكلفة والتسعير | `PRIC_M_NEW` و`PRIC_M_NEW_1` و`PRIC_M_NEW_DEL` و`PRIC_M_NEW_DEL_1` (78–101 سطراً)، `CHK_CHG_PRI_F` | إعادة احتساب التكلفة والأسعار من حركات `BIL_DET`/`STO_MOV_D` |
| المخزون والوحدات | `CHK_STO_NO_F1`، `UNI_CHG_F1`، `GET_UCTY`، `STO_INV_INSERT` (حزمة `STO_INV_DATASOURCE`) | فحص الكمية المتاحة وتحويل الوحدات والجرد |
| التفقيط (الكتابة بالحروف) | `NF_NAM` و`NS_NAM` و`NT_NAM` و`L_NUM` | تحويل المبالغ إلى نص عربي («تسعة عشر ألفاً وخمسمائة») |
| عام وخطر | **`CALL_SQL(P_TXT)`:** `EXECUTE IMMEDIATE P_TXT` لأي نص SQL يُمرَّر. `RE_COM` و`CHECK_CONNECT` و`GET_NO` بـSQL ديناميكي. `LOB_TO_FILE` يكتب ملفات | انظر SEC-10 في [10](10-ROLES-PERMISSIONS.md) |
| حزم | `ACC_DATA` و`AC_DATA2` (مصدر بيانات تقارير الحسابات، View `AC_DAY2`)، `DATE_LOV` (177 سطراً، قوائم التواريخ) | — |

## 6. العائلات ونمط التسمية
| البادئة | الجداول (من 278) | المجال |
|---|---|---|
| `SYS*` / `USE_PRI` / `PRIVLAGE` / `PRV_GRO` / `USR*` / `REP_*` / `SCR_CLS` / `SEQ_*` | ~45 | الإعداد والقوائم والصلاحيات والتقارير والترقيم |
| `ACC*` / `ACCOUNT` / `BAL*` / `ENTRY*` / `ENT_*` | ~30 | المحاسبة |
| `STO*` / `BIL*` / `MAT*` / `KIN*` / `UNI*` | ~105 | المخزون والفواتير والأصناف |
| `MAC*` / `MACHINE` / `POI_*` | 7 | المحطة ونقاط البيع |
| `CUSTOMERS` / `CUS*` / `IMP*` / `PAY_*` / `ORD_KIN` | ~12 | العملاء والموردون وطرق الدفع |
| `COS*` / `AGE*` / `TST*` / `LCS*` / `GLA*` / `TRANS*` / `CHK*` / `SHIP_ORD_*` / `PRO_EXP_*` / `SYN*` | ~55 | وحدات غير مستخدمة في المحطة |

- **66 جدولاً نسخاً** (`_BAK` و`_BAK2` و`_TMP` و`_CPY` و`_ARC`…)، و12 View `*_BAK`.
- النسخ الاحتياطية الداخلية تتم بنسخ الجداول داخل المخطط نفسه.

## 7. ما بقي غير متاح 🔒
- صفوف جدول `PRIVLAGE` (أسماء الصلاحيات الـ224) و`POI_SEL` موجودة في ملف DMP بصيغة ثنائية، ولم تُقرأ. قراءتها ممكنة بفك صيغة صفوف `exp` قراءةً فقط. هي ليست بيانات عملاء، لكنها خطوة إضافية.
- الإحصاءات (`ANALSTATS`) ومساحات الجداول (TABLESPACE) موجودة في DDL الخام، ولم تُحلَّل لأنها لا تخص منطق العمل.
- إعدادات الخادم وحسابات Oracle الأخرى.
