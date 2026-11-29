# 12 — المخططات (Mermaid)

العلاقات مستنتجة من أسماء الأعمدة والبيانات. لا توجد قيود FK مؤكدة (انظر [07](07-DATABASE-SCHEMA.md)). كل رابط معلَّم بـ✅ تحقَّق بالبيانات، أو بـ🟡 مستنتج.

## 1. ERD — المحطة والمحاسبة والمخزون
```mermaid
erDiagram
  STO_INF ||--o{ MACHINE : "SIID ✅"
  MAT_KIN ||--o{ MACHINE : "BAR_COD→صنف 🟡"
  MACHINE ||--o{ MAC_MOV_D : "MAID ✅"
  MAC_MOV_M ||--|{ MAC_MOV_D : "MMMID ✅"
  MAC_BIL_M ||--o{ MAC_MOV_D : "MBMID (قراءات مستهلكة) ✅"
  STO_INF ||--o{ MAC_BIL_M : "SIID ✅"
  MAC_BIL_M ||--o{ MAC_BIL_D : "MBMID ✅"
  ACCOUNT ||--o{ MAC_BIL_D : "ACID (عميل آجل) ✅"
  MAC_BIL_M |o--|| ENTRY : "ENID + BKID=10 ✅"
  MAC_BIL_M |o--|| STO_MOV_M : "SMMID + SMKID=2 🟡"
  ENTRY ||--|{ ACC_MOV : "(BKID,ENID) ✅"
  ACCOUNT ||--o{ ACC_MOV : "ACID ✅"
  BON_KIN ||--o{ ENTRY : "BKID ✅"
  ACCOUNT ||--o{ ACCOUNT : "ACFN (الأب) 🟡"
  ACC_KIN ||--o{ ACCOUNT : "AKID ✅"
  ACC_GRO ||--o{ ACCOUNT : "AGID ✅"
  ACCOUNT ||--o| CUSTOMERS : "ACID ✅"
  CUS_TYP ||--o{ CUSTOMERS : "CTID ✅"
  ACCOUNT ||--o| IMP_INF : "ACID (مورد) ✅"
  STO_MOV_M ||--|{ STO_MOV_D : "(SMKID,SMMID) ✅"
  STO_INF ||--o{ STO_MOV_M : "SIID ✅"
  MAT_KIN ||--o{ STO_MOV_D : "MKID ✅"
  STO_INF ||--o{ STO_MAS : "SIID (رصيد الصنف) ✅"
  MAT_KIN ||--o{ STO_MAS : "MKID ✅"
  BIL_MAS ||--|{ BIL_DET : "(BKID,BMID) ✅"
  BIL_KIN ||--o{ BIL_MAS : "BKID ✅"
  SYS_CUR ||--o{ ENTRY : "SCID ✅"
  YEAR_ACC ||--o{ ENTRY : "نطاق التاريخ 🟡"
  APP_ENT_M ||--|{ APP_ENT_D : "AEMID ✅"
  APP_ENT_D }o--|| ENTRY : "(BKID,ENID) ✅"
```

## 2. الإعداد والصلاحيات
```mermaid
erDiagram
  SYS_USR ||--o{ USE_PRI : "SUID ✅"
  SYS_USR ||--o{ USR_ARC : "SUID ✅"
  SYS_USR ||--o{ SYS_LOG : "SUID ✅"
  SYS_MNU_M ||--|{ SYS_MNU_D : "SMMID ✅"
  SYS_SCR_M ||--o{ SYS_MNU_D : "SSID ✅"
  SYS_REP_M ||--|{ SYS_REP_D : "SRID ✅"
  SYS_TYP ||--o{ SYS_SCR_M : "STID (MS1) ✅"
  SYS_TAB ||--|{ SYS_TAB_F : "STID ✅"
```

## 3. اعتماد الوحدات (Module Dependency)
```mermaid
flowchart LR
  CFG["الإعدادات\nSYS_* / USERS / YEAR_ACC / SYS_SET"] --> ACC["الحسابات\nACCOUNT / ENTRY / ACC_MOV"]
  CFG --> ITM["الأصناف\nMAT_KIN / KIN_INF / UNI_*"]
  ITM --> STO["المخازن\nSTO_INF / STO_MOV / STO_MAS"]
  ACC --> PAR["العملاء والموردون\nCUSTOMERS / IMP_INF"]
  STO --> BIL["الفواتير\nBIL_MAS / BIL_DET"]
  PAR --> BIL
  BIL --> ACC
  STO --> ST["المحطة\nMACHINE / MAC_MOV / MAC_BIL"]
  PAR --> ST
  ST -->|سند آلي BKID=10| ACC
  ST -->|أمر صرف SMKID=2| STO
  ACC --> FIN["الختامي\nFINAL_ACCOUNT / BAL_ACC / ENT_CLS"]
  STO --> FIN
```

## 4. خريطة التنقل بين الشاشات
```mermaid
flowchart TB
  L[LOGIN_form_s] --> M[main_program]
  M -->|1| A["الحسابات: ACCOUNT_MAS · entry_normal_NOW · box_move · YEAR_ACC(استعلام) · ACTION(ترحيل) · STATEMENT · WIN_MAT · FINAL_ACCOUNT · UNAPP_*"]
  M -->|2| B["الفواتير: BILL_MOV_OUT/IN · CUSTOMERS · IMP_INFO · BILL_REPORT · UNAP_BILL · POI_SEL"]
  M -->|3| S["المخازن: STOR_MOV_OUT/IN · STOR_INVENTORY · ARCHIVE_ACC"]
  M -->|4| I["الأصناف: MAT_KIN · PRICE · UNI_KIN · KIN_GRO"]
  M -->|5| C["الإعدادات: USERS · SETUP · SYS_REF · BACKUP · MAINT_SYS · BRA_INF"]
  M -->|فواتير المحطات| P[MACHIN_BIL]
  M -->|حركة المحطة| R[MACHIN_MOV]
  M -->|أرشيف المحطات| Q[MAC_ARC]
  P -->|F9| LOV1["LOV أرقام العملاء / نقاط البيع / المخازن / العملات"]
  P --> REP1[MAC_BIL_REP]
  R --> REP2[MAC_DAILY_*_REP]
  Q --> REP3[MAC_ARC_REP112 / MAC_MAV_ARC_REP]
```
ربط بعض عناصر القائمة بأسماء الملفات 🟡 (من الاستدعاءات النصية). أزرار المحطة ✅.

## 5. دورة حياة المستند وتدفق الترحيل المحاسبي
انظر مخطط الحالة والتسلسل في [06](06-ACCOUNTING-WORKFLOWS.md) §1 و§4 و§5.

## 6. الأدوار
```mermaid
flowchart LR
  U["مستخدم SYS_USR"] -->|N صلاحية| P["USE_PRI (PRID)"]
  P --> S["شاشات SYS_SCR_M"]
  P --> O["عمليات: إضافة/تعديل/حذف/إلغاء ترحيل/بيع بأقل من التكلفة/تجاوز الخصم"]
  P --> R["تقارير SYS_REP_M"]
  U -->|عند الدخول| Y["سنة مالية YEAR_ACC"]
  U -->|عند الدخول| BR["فرع BRA_INF"]
```
