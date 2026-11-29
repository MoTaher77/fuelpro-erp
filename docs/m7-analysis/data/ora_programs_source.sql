-- PROCEDURE CALL_SQL
CREATE PROCEDURE call_SQL(P_TXT IN VARCHAR2)
is


v_pro varchar2(3000);
v_sql varchar2(3000);
v_sql2 varchar2(3000);
v_link varchar2(3000);

x number;

y number;
v_link2 varchar2(3000); 
v_tab_name varchar2(3000);
v_date varchar2(300);
begin

    
                execute immediate P_TXT ;
    --update   tables_name set tb_last_date=v_date where tb_no=r2.tb_no ;

--commit;

EXCEPTION
   -- EXCEPTION WHEN NO_DATA_FOUND  THEN
    -- NULL;
        
     
     WHEN OTHERS THEN
     NULL;   
end;
/

-- PROCEDURE PRIC_M_NEW_1
CREATE PROCEDURE PRIC_M_NEW_1(P_BKID IN NUMBER,P_BMID IN NUMBER,P_TYPE IN VARCHAR2,P_SUID IN VARCHAR2,ME_ER OUT VARCHAR2)IS


CURSOR BD_CR  IS SELECT * FROM BIL_DET
WHERE BKID=P_BKID AND BMID=P_BMID;

CURSOR STD_CR  IS SELECT * FROM STO_MOV_D
WHERE SMKID=P_BKID AND SMMID=P_BMID;

CURSOR MAT_CR(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER,SI IN NUMBER) IS SELECT KICP FROM KIN_INF
	WHERE KGID=KG AND MKID=MK AND UKID=UK AND SCID=SI ;

CURSOR MAT_CR_C(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER,SI IN NUMBER) IS SELECT  KICP FROM KIN_INF
	WHERE KGID=KG AND MKID=MK AND UKID=UK AND SCID=SI ;


W NUMBER;

X NUMBER;

Z NUMBER;
NO_STO NUMBER;

Y NUMBER;
UN_M NUMBER;
RAT_F NUMBER;
NO_F NUMBER;
NO_FF NUMBER;
PRI_F NUMBER;
RAT_F_C NUMBER;
NO_F_C NUMBER;
NO_FF_C NUMBER;
PRI_F_C NUMBER;
ST_SI NUMBER:=1;
SC_M NUMBER:=1;
RT_M NUMBER:=1;
BEGIN

	IF P_BKID IS NULL OR P_BMID IS NULL OR P_TYPE IS NULL THEN
		ME_ER:='خطاء 1';
		RAISE NO_DATA_FOUND;
END IF;

SELECT NVL(SSACID,1) INTO ST_SI FROM SYS_SET  WHERE ---STO-CONT
 SSID=403 ; 
	
SELECT  NVL(SSACID,1) INTO Y  FROM SYS_SET WHERE SSID=205;


IF Y=1 THEN 
	Y:=0;

ELSIF 	Y=2 THEN 
	Y:=1;

	ELSE
	Y:=0;

	END IF; 	

---------------------------------------------------------BILL-----------------------------
---------------------------------------------------------BILL-----------------------------
IF P_TYPE='BIL' THEN 

        
      FOR BIL_REC IN BD_CR   LOOP  
      	BEGIN
      
      	X:=NULL;
      	Z:=0;
      	NO_STO:=0;
 --------------------------------GET DATA----------------     	
UN_M:=UNI_CHG_F1(BIL_REC.KGID,BIL_REC.MKID,0,0,0,4);
IF UN_M IS NULL OR UN_M<=0 THEN 
		ME_ER:='خطأ في بيانات الربط';
		RAISE NO_DATA_FOUND;
END IF;

RAT_F:=UNI_CHG_F1(BIL_REC.KGID,BIL_REC.MKID,BIL_REC.UKID,UN_M,0,3);
IF RAT_F IS NULL OR RAT_F<=0 THEN 
		ME_ER:='خطأ في بيانات الربط';
		RAISE NO_DATA_FOUND;
END IF;

NO_F:=ROUND(NVL(RAT_F,0)*NVL(BIL_REC.BDNO,0),3);
NO_FF:=ROUND(NVL(RAT_F,0)*NVL(BIL_REC.BDNF,0),3);
PRI_F:=ROUND(NVL(BIL_REC.BDNCP,0)/NVL(RAT_F,1),3);
--------------------------------GET DATA----------------
      		IF (NOT MAT_CR%ISOPEN) THEN  
          OPEN MAT_CR(BIL_REC.KGID,BIL_REC.MKID,UN_M,1);  
      		END IF;
      				
       FETCH MAT_CR INTO X; 
        
  IF  (MAT_CR%NOTFOUND) OR X=0 THEN 
        
         IF X=0 THEN       	
               UPDATE KIN_INF SET KICP=ROUND(PRI_F,3)
               WHERE KGID=BIL_REC.KGID AND MKID=BIL_REC.MKID AND UKID=UN_M AND SCID=1;
               ELSE       
5
/

-- PROCEDURE RE_COM
CREATE PROCEDURE RE_COM (P_US IN VARCHAR2 ,P_TYPE IN NUMBER ,P_ERR OUT VARCHAR2) IS
X NUMBER:=0;
TXT_C VARCHAR2(1000);
BEGIN
	for i in ( SELECT o.name object_name,DECODE (o.type#,
                  0, 'NEXT OBJECT',
                  1, 'INDEX',
                  2, 'TABLE',
                  3, 'CLUSTER',
                  4, 'VIEW',
                  5, 'SYNONYM',
                  6, 'SEQUENCE',
                  7, 'PROCEDURE',
                  8, 'FUNCTION',
                  9, 'PACKAGE',
                  11, 'PACKAGE BODY',
                  12, 'TRIGGER',
                  13, 'TYPE',
                  14, 'TYPE BODY',
                  19, 'TABLE PARTITION',
                  20, 'INDEX PARTITION',
                  21, 'LOB',
                  22, 'LIBRARY',
                  23, 'DIRECTORY',
                  24, 'QUEUE',
                  28, 'JAVA SOURCE',
                  29, 'JAVA CLASS',
                  30, 'JAVA RESOURCE',
                  32, 'INDEXTYPE',
                  33, 'OPERATOR',
                  34, 'TABLE SUBPARTITION',
                  35, 'INDEX SUBPARTITION',
                  40, 'LOB PARTITION',
                  41, 'LOB SUBPARTITION',
                  43, 'DIMENSION',
                  44, 'CONTEXT',
                  46, 'RULE SET',
                  47, 'RESOURCE PLAN',
                  48, 'CONSUMER GROUP',
                  51, 'SUBSCRIPTION',
                  52, 'LOCATION',
                  55, 'XML SCHEMA',
                  56, 'JAVA DATA',
                  57, 'EDITION',
                  59, 'RULE',
                  60, 'CAPTURE',
                  61, 'APPLY',
                  62, 'EVALUATION CONTEXT',
                  66, 'JOB',
                  67, 'PROGRAM',
                  68, 'JOB CLASS',
                  69, 'WINDOW',
                  72, 'SCHEDULER GROUP',
                  74, 'SCHEDULE',
                  79, 'CHAIN',
                  81, 'FILE GROUP',
                  82, 'MINING MODEL',
                  87, 'ASSEMBLY',
                  90, 'CREDENTIAL',
                  92, 'CUBE DIMENSION',
                  93, 'CUBE',
                  94, 'MEASURE FOLDER',
                  95, 'CUBE BUILD PROCESS',
                  100, 'FILE WATCHER',
                  101, 'DESTINATION',
                  'UNDEFINED'
                 ) N_TYPE
    FROM   SYS.obj$ o, SYS.USER$ u
      WHERE  o.TYPE# IN (1,2,4,5,6,7,8,9,11,12,66,67,68,72,74) AND
     o.STATUS !=1
    AND    o.owner# = u.USER#
    AND    o.linkname IS NULL
   AND    u.NAME = P_US

) LOOP

  NULL;  
 TXT_C:='ALTER '||i.N_TYPE||' '||P_US||'.'||i.object_name||' COMPILE';
 BEGIN
  Execute Immediate TXT_C;
 EXCEPTION WHEN OTHERS THEN
      NULL;
 END;

END LOOP;

END;
/

-- PROCEDURE LOB_TO_FILE
CREATE PROCEDURE lob_to_file(NUM_blob in NUMBER) IS 
t_blob BLOB;
t_len NUMBER;
t_file_name VARCHAR2(255);
t_output SYS.UTL_FILE.file_type;
t_TotalSize number;
t_position number := 1;
t_chucklen NUMBER := 4096;
t_chuck raw(4096);
t_remain number;
BEGIN
-- Get length of blob
SELECT SYS.DBMS_LOB.getlength (ASVIMG), FILENAME
INTO t_TotalSize, t_file_name FROM OLA_VIW_2 where ASVid = NUM_blob;
t_remain := t_TotalSize;
-- The directory TEMPDIR should exist before executing
t_output := SYS.UTL_FILE.fopen ('MY_IMEG', t_file_name, 'wb', 32760);
-- Get BLOB
	
SELECT ASVIMG INTO t_blob FROM OLA_VIW_2 where ASVid = NUM_blob;
-- Retrieving BLOB
     
WHILE t_position < t_TotalSize
LOOP
SYS.DBMS_LOB.READ (t_blob, t_chucklen, t_position, t_chuck);
     
SYS.UTL_FILE.put_raw (t_output, t_chuck);
     
SYS.UTL_FILE.fflush (t_output);
t_position := t_position + t_chucklen;
t_remain := t_remain - t_chucklen;
IF t_remain < 4096
THEN
t_chucklen := t_remain;
END IF;

END LOOP;
SYS.utl_file.fclose(t_output);
EXCEPTION 
WHEN OTHERS THEN 
BEGIN 
--error_number := sqlcode; 
--error_message := substr(sqlerrm ,1 ,100); 
RAISE; 
--utl_file.fclose_all; 
END; 
END;
/

-- PROCEDURE PRIC_M_NEW
CREATE PROCEDURE PRIC_M_NEW (P_BKID IN NUMBER,P_BMID IN NUMBER,P_TYPE IN VARCHAR2,P_SUID IN VARCHAR2,ME_ER OUT VARCHAR2)IS

BD_REC BIL_DET%ROWTYPE;
ST_REC STO_MOV_D%ROWTYPE;

 
CURSOR BD_CR  IS SELECT * FROM BIL_DET
WHERE BKID=P_BKID AND BMID=P_BMID;

CURSOR STD_CR  IS SELECT * FROM STO_MOV_D
WHERE SMKID=P_BKID AND SMMID=P_BMID;



CURSOR MAT_CR(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER,SI IN NUMBER) IS SELECT NVL(KICP,0) FROM KIN_INF
	WHERE KGID=KG AND MKID=MK AND UKID=UK AND SCID=SI ;

	CURSOR STO_CR(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER) IS SELECT SUM(NVL(SMNO,0)+NVL(SMHO,0)) FROM STO_MAS
	WHERE KGID=KG AND MKID=MK AND UKID=UK ;


 

X NUMBER;


Z NUMBER;

NO_STO NUMBER;


Y NUMBER;


BEGIN


	
	

	IF P_BKID IS NULL OR P_BMID IS NULL OR P_TYPE IS NULL THEN
		ME_ER:='خطاء 1';
END IF;
	
SELECT  NVL(SSACID,1) INTO Y  FROM SYS_SET WHERE SSID=205;


IF Y=1 THEN 
	Y:=0;

ELSIF 	Y=2 THEN 
	Y:=1;

	ELSE
	Y:=0;

	END IF; 	


IF P_TYPE='BIL'  THEN   
      
        
      FOR BD_REC IN BD_CR   LOOP  
      BEGIN	
      	
      	X:=0;
      	Z:=0;
      	NO_STO:=0;
      	
      		IF (NOT MAT_CR%ISOPEN) THEN  
          OPEN MAT_CR(BD_REC.KGID,BD_REC.MKID,BD_REC.UKID,1);  
      		END IF;
      				
       FETCH MAT_CR INTO X;  
  IF  (MAT_CR%NOTFOUND)  THEN 
               
                  
5
/

-- PROCEDURE ADD_MATR
CREATE PROCEDURE ADD_MATR(P_SUPID IN VARCHAR2 ,P_MS OUT VARCHAR2) IS
tmpVar VARCHAR2(5000):=NULL;
tmpTAP VARCHAR2(200):=NULL;
BEGIN

tmpTAP:='APP_TAP';
   tmpVar :=' CREATE MATERIALIZED VIEW '||tmpTAP||' 
BUILD IMMEDIATE 
REFRESH FORCE

ON DEMAND
AS
SELECT * FROM '||tmpTAP||'@E_MAS2 ';
M.call_SQL('DROP MATERIALIZED VIEW '||TMPTAP);
M.call_SQL(tmpVar);
	--SYNCHRONIZE;
FOR X IN (SELECT * FROM M.APP_TAP WHERE ATTY IS NOT NULL) LOOP

--tmpTAP:='APP_UNI_KIN';
   tmpVar :=' CREATE MATERIALIZED VIEW '||X.ATMN||' 
BUILD IMMEDIATE 
REFRESH FORCE

ON DEMAND
AS
SELECT SUPID,BIID,YAID,'||X.ATCL||' FROM '||X.ATTN||'@E_MAS2 WHERE SUPID='||P_SUPID;
M.call_SQL('DROP MATERIALIZED VIEW '||X.ATMN);
M.call_SQL(tmpVar);
-------------------------

END LOOP;

FOR X IN (SELECT * FROM APP_TAP WHERE ATTY IS NULL) LOOP

--tmpTAP:='APP_UNI_KIN';
   tmpVar :=' CREATE MATERIALIZED VIEW '||X.ATMN||' 
BUILD IMMEDIATE 
REFRESH FORCE

ON DEMAND
AS
SELECT '||X.ATCL||' FROM '||X.ATTN||'@E_MAS2 WHERE SUPID='||P_SUPID;
M.call_SQL('DROP MATERIALIZED VIEW '||X.ATMN);
M.call_SQL(tmpVar);
-------------------------

END LOOP;

P_MS:=NULL;
   EXCEPTION
     WHEN NO_DATA_FOUND THEN
       P_MS:='ERORR N';
     WHEN OTHERS THEN
       -- Consider logging the error and then re-raise
       RAISE;
       -- P_MS:='ERORR O';
END;
/

-- PROCEDURE PRIC_M_NEW_DEL
CREATE PROCEDURE PRIC_M_NEW_DEL (P_BKID IN NUMBER,P_BMID IN NUMBER,P_TYPE IN VARCHAR2,P_SUID IN VARCHAR2,ME_ER OUT VARCHAR2)IS

BD_REC BIL_DET%ROWTYPE;
ST_REC STO_MOV_D%ROWTYPE;

 
CURSOR BD_CR  IS SELECT * FROM BIL_DET
WHERE BKID=P_BKID AND BMID=P_BMID;

CURSOR STD_CR  IS SELECT * FROM STO_MOV_D
WHERE SMKID=P_BKID AND SMMID=P_BMID;



CURSOR MAT_CR(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER,SI IN NUMBER) IS SELECT NVL(KICP,0) FROM KIN_INF
	WHERE KGID=KG AND MKID=MK AND UKID=UK AND SCID=SI ;

	CURSOR STO_CR(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER) IS SELECT SUM(NVL(SMNO,0)+NVL(SMHO,0)) FROM STO_MAS
	WHERE KGID=KG AND MKID=MK AND UKID=UK ;


 

X NUMBER;


Z NUMBER;

NO_STO NUMBER;

Y NUMBER;
BEGIN


	
	

	IF P_BKID IS NULL OR P_BMID IS NULL OR P_TYPE IS NULL THEN
		ME_ER:='خطاء 1';
END IF;
	
 	SELECT  NVL(SSACID,1) INTO Y  FROM SYS_SET WHERE SSID=205;


IF Y=1 THEN 
	Y:=0;

ELSIF 	Y=2 THEN 
	Y:=1;

	ELSE
	Y:=0;


	END IF; 
	

IF P_TYPE='BIL'  THEN   
      
        
      FOR BD_REC IN BD_CR   LOOP  
      BEGIN	
      	
      	X:=0;
      	Z:=0;
      	NO_STO:=0;
      	
      		IF (NOT MAT_CR%ISOPEN) THEN  
          OPEN MAT_CR(BD_REC.KGID,BD_REC.MKID,BD_REC.UKID,1);  
      		END IF;
      				
       FETCH MAT_CR INTO X;  
  IF  (MAT_CR%NOTFOUND)  THEN 
       	
          
          
5
/

-- PROCEDURE PRIC_M_NEW_DEL_1
CREATE PROCEDURE PRIC_M_NEW_DEL_1(P_BKID IN NUMBER,P_BMID IN NUMBER,P_TYPE IN VARCHAR2,P_SUID IN VARCHAR2,ME_ER OUT VARCHAR2)IS


CURSOR BD_CR  IS SELECT * FROM BIL_DET
WHERE BKID=P_BKID AND BMID=P_BMID;

CURSOR STD_CR  IS SELECT * FROM STO_MOV_D
WHERE SMKID=P_BKID AND SMMID=P_BMID;

CURSOR MAT_CR(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER,SI IN NUMBER) IS SELECT KICP FROM KIN_INF
	WHERE KGID=KG AND MKID=MK AND UKID=UK AND SCID=SI ;

CURSOR MAT_CR_C(KG IN NUMBER,MK IN NUMBER,UK IN NUMBER,SI IN NUMBER) IS SELECT KICP FROM KIN_INF
	WHERE KGID=KG AND MKID=MK AND UKID=UK AND SCID=SI ;


W NUMBER;

X NUMBER;

Z NUMBER;
NO_STO NUMBER;

Y NUMBER;
UN_M NUMBER;
RAT_F NUMBER;
NO_F NUMBER;
NO_FF NUMBER;
PRI_F NUMBER;
RAT_F_C NUMBER;
NO_F_C NUMBER;
NO_FF_C NUMBER;
PRI_F_C NUMBER;
SC_M NUMBER:=1;
RT_M NUMBER:=1;
BEGIN


	
	

	IF P_BKID IS NULL OR P_BMID IS NULL OR P_TYPE IS NULL THEN
		ME_ER:='خطاء 1';
		RAISE NO_DATA_FOUND;
END IF;
	
SELECT  NVL(SSACID,1) INTO Y  FROM SYS_SET WHERE SSID=205;


IF Y=1 THEN 
	Y:=0;

ELSIF 	Y=2 THEN 
	Y:=1;

	ELSE
	Y:=0;

	END IF; 	

---------------------------------------------------------BILL-----------------------------
---------------------------------------------------------BILL-----------------------------
IF P_TYPE='BIL' THEN 

        
      FOR BIL_REC IN BD_CR   LOOP  
      BEGIN	
      
      	X:=NULL;
      	Z:=0;
      	NO_STO:=0;
 --------------------------------GET DATA----------------     	
UN_M:=UNI_CHG_F1(BIL_REC.KGID,BIL_REC.MKID,0,0,0,4);
IF UN_M IS NULL OR UN_M<=0 THEN 
		ME_ER:='خطأ في بيانات الربط';
		RAISE NO_DATA_FOUND;
END IF;

RAT_F:=UNI_CHG_F1(BIL_REC.KGID,BIL_REC.MKID,BIL_REC.UKID,UN_M,0,3);
IF RAT_F IS NULL OR RAT_F<=0 THEN 
		ME_ER:='خطأ في بيانات الربط';
		RAISE NO_DATA_FOUND;
END IF;

NO_F:=ROUND(NVL(RAT_F,0)*NVL(BIL_REC.BDNO,0),3);
NO_FF:=ROUND(NVL(RAT_F,0)*NVL(BIL_REC.BDNF,0),3);
PRI_F:=ROUND(NVL(BIL_REC.BDLCP,0)/NVL(RAT_F,1),3);
--------------------------------GET DATA----------------
      		IF (NOT MAT_CR%ISOPEN) THEN  
          OPEN MAT_CR(BIL_REC.KGID,BIL_REC.MKID,UN_M,1);  
      		END IF;
      				
       FETCH MAT_CR INTO X; 
        
  IF  (MAT_CR%NOTFOUND) OR X=0 THEN 
        
         IF X=0 THEN       	
               UPDATE KIN_INF SET KICP=ROUND(PRI_F,3)
               WHERE KGID=BIL_REC.KGID AND MKID=BIL_REC.MKID AND UKID=UN_M AND SCID=1;
               ELSE       
5
/

-- FUNCTION GET_UCTY
CREATE FUNCTION GET_UCTY (F_KGID in number,F_MKID IN NUMBER) RETURN
 NUMBER IS
X NUMBER:=0;
bEGIN
	IF F_KGID IS  NULL OR F_MKID IS NULL THEN 
		RETURN 0;
	END IF;
	
 select MAX(UCTY) into X
from UNI_CHG 
where KGID=F_KGID AND MKID=F_MKID;
return NVL(X,0);
exception 
when no_data_found then
return 0; 
WHEN OTHERS THEN 

RETURN 0;

END;
/

-- FUNCTION UNI_CHG_F1
CREATE FUNCTION UNI_CHG_F1(F_KGID IN NUMBER,F_MKID IN NUMBER,F_UKID_F IN NUMBER,
F_UKID_T IN NUMBER,F_NO IN NUMBER,F_TY IN NUMBER)  RETURN  NUMBER IS
 
A NUMBER ;
UC_F NUMBER;
UC_T NUMBER;

Y NUMBER;
CHIN_NO2 NUMBER;
CHIN_NO NUMBER;
X NUMBER:=0;
BEGIN


IF F_TY IS NULL THEN
		RETURN 0;
END IF;

---------------------------GET DATA --------------------------
IF F_TY=4 THEN 
	if F_KGID is null OR F_MKID IS NULL   then 
		return 0;
	end if;
	
	SELECT NVL(MAX(UCTY),1)  INTO X FROM UNI_CHG WHERE KGID=F_KGID AND MKID=F_MKID;
	
SELECT UKMS INTO A FROM UNI_CHG WHERE KGID=F_KGID AND MKID=F_MKID AND UCTY=X;


RETURN A;

---------------------------GET DATA --------------------------

---------------------------CHG BET UNI--------------------------
---------------------------CHG BET UNI--------------------------	
ELSIF F_TY IN (1,2,3) THEN
	
	
	if F_KGID is null OR F_MKID IS NULL OR F_UKID_F IS NULL OR F_UKID_T IS NULL  then 
		return 0;
	end if;
	
	IF F_TY IN(1,2) AND F_NO IS NULL THEN
		RETURN 0;
	END IF;
	
	
		
	IF F_UKID_F=F_UKID_T THEN 
		
	IF F_TY IN(1,2) THEN 
			RETURN F_NO;
	ELSE  
		RETURN 1;
		
	END IF;
	
	END IF;
	
	SELECT NVL(UCTY,0) INTO UC_F FROM UNI_CHG WHERE KGID=F_KGID AND MKID=F_MKID AND UKMS=F_UKID_F;
		SELECT NVL(UCTY,0) INTO UC_T FROM UNI_CHG WHERE KGID=F_KGID AND MKID=F_MKID AND UKMS=F_UKID_T;
	
	IF UC_F<UC_T THEN 
		A:=1;
		 Y:=UC_F;
		  X:=UC_T;
			ELSIF UC_F=UC_T THEN
	
	RETURN 0;
	
	ELSE
		A:=2;
		Y:=UC_T;
		  X:=UC_F;
	END IF;
	
	
	
	LOOP 
	
	 
	 SELECT NVL(UCNO,0) INTO CHIN_no2  FROM UNI_CHG
	 WHERE KGID=F_KGID  AND MKID=F_MKID AND UCTY=Y;
	
	IF Y=X THEN 
		IF F_TY=1 THEN
			IF  A=1 THEN 
			RETURN (ROUND(NVL(F_NO,0)*NVL(CHIN_NO,0),9));
			ELSE
					RETURN (ROUND(NVL(F_NO,0)/NVL(CHIN_NO,1),9));
			END IF;

		END IF;
		
		IF F_TY=2 THEN
			IF  A=1 THEN 
			RETURN (ROUND(NVL(F_NO,0)/NVL(CHIN_NO,0),9));
			ELSE
					RETURN (ROUND(NVL(F_NO,0)*NVL(CHIN_NO,1),9));
			END IF;

		END IF;
		
			IF F_TY=3 THEN
			IF  A=1 THEN 
			RETURN (CHIN_NO);
			ELSE
					RETURN (ROUND(1/NVL(CHIN_NO,1),9));
			END IF;
			END IF;
/

-- FUNCTION CHK_DAT_F1
CREATE FUNCTION CHK_DAT_F1 (MOV_F IN VARCHAR2,TO_D IN DATE,YAID_F IN NUMBER,ACID_F IN NUMBER)  RETURN  NUMBER IS

MA NUMBER;

 CURSOR CR_BAL1 IS SELECT 1  FROM YEAR_ACC  WHERE YAST=1 AND 
YAID=YAID_F AND LA_CL3 IS NOT NULL;

CURSOR CR_BAL2 IS SELECT 1  FROM YEAR_ACC  WHERE YAST=1 AND 
YAID=YAID_F AND LA_CL2 IS NOT NULL;

CURSOR CR_BAL3 IS SELECT 1  FROM YEAR_ACC  WHERE YAST=1 AND 
YAID=YAID_F AND LA_CL1 IS NOT NULL;

LA_F NUMBER:=NULL;

CR DATE;
AC_KI NUMBER;


BEGIN
	
IF MOV_F IS NULL OR TO_D IS NULL OR YAID_F IS NULL  THEN 
	RETURN 3;
END IF;


IF MOV_F='ENT' AND ACID_F IS NULL THEN 
		RETURN 3;
END IF;
------------------------------------------------------------***********************************-------------------------
------------------------------------------------------------***********************************-------------------------

IF MOV_F='STO' THEN 

  -- متاجره
	
OPEN CR_BAL3 ;
FETCH CR_BAL3 INTO LA_F;
IF (CR_BAL3%FOUND) THEN 
	CLOSE CR_BAL3;
	SELECT LA_CL1  INTO CR FROM YEAR_ACC WHERE YAST=1 AND YAID=YAID_F;

	--IF TO_DATE(TO_CHAR(CR,'DD-MM-YYYY'),'DD-MM-YYYY')>TO_D THEN
			IF CR>TO_D THEN  
	RETURN 2;
	ELSE
		RETURN 1;
		
	END IF;
	ELSE 
	
	CLOSE CR_BAL3;
	
	RETURN 1;
END IF;
------------------------------------------------------------***********************************-------------------------
------------------------------------------------------------***********************************-------------------------
ELSIF MOV_F='BIL' THEN    -- ارباح وخسائر
OPEN CR_BAL3 ;
FETCH CR_BAL3 INTO LA_F;
IF (CR_BAL3%FOUND) THEN 
	CLOSE CR_BAL3;
	SELECT LA_CL1  INTO CR FROM YEAR_ACC WHERE YAST=1 AND YAID=YAID_F;

	IF CR >TO_D THEN 
MA:=2;
	ELSE
		MA:=1;
	END IF;
	ELSE 

	CLOSE CR_BAL3;
	MA:=1;
	END IF;

OPEN CR_BAL2 ;
FETCH CR_BAL2 INTO LA_F;
IF (CR_BAL2%FOUND) THEN 
	CLOSE CR_BAL2;
		SELECT LA_CL2  INTO CR FROM YEAR_ACC WHERE YAST=1 AND YAID=YAID_F;
		
	IF CR >TO_D THEN 
	MA:=2;
			ELSE
		MA:=1;
	END IF;
ELSE 
	CLOSE CR_BAL2;
	
MA:=1;
END IF;
RETURN MA;
------------------------------------------------------------***********************************-------------------------
------------------------------------------------------------***********************************-------------------------
ELSIF MOV_F='ENT'  THEN    --ميزانيه

SELECT AKID INTO AC_KI FROM ACCOUNT WHERE ACID=ACID_F;

IF AC_KI=3 THEN 
OPEN CR_BAL3 ;
FETCH CR_BAL3 INTO LA_F;
IF (CR_BAL3%FOUND) THEN 
	CLOSE CR_BAL3;
	SELECT LA_CL1  INTO CR FROM YEAR_ACC WHERE YAST=1 AND YAID=YAID_F;

	IF CR >TO_D THEN 
	RETURN 2;
	ELSE
		RETURN 1;
		
	END IF;
	ELSE 
	
	CLOSE CR_BAL3;
	
	RETURN 1;
	END IF;
------------------------------------------------------------***********************************-------------------------	
ELSIF AC_KI=2 THEN 

OPEN CR_BAL2 ;
FETCH CR_BAL2 INTO LA_F;
IF (CR_BAL2%FOUND) THEN 
	CLOSE CR_BAL2;
		SELECT LA_CL2  INTO CR FROM YEAR_ACC WHERE YAST=1 AND YAID=YAID_F;
		
	IF CR >TO_D THEN 
		RETURN 2;
			ELSE
		RETURN 1;
	END IF;
ELSE 
	CLOSE CR_BAL2;
	
	RETURN 1;
END IF;
------------------------------------------------------------***********************************-------------------------
ELSIF AC_KI=1 THEN 
OPEN CR_BAL1 ;
FETCH CR_BAL1 INTO LA_F;
IF (CR_BAL1%FOUND) THEN 
	CLOSE CR_BAL1;
		SELECT LA_CL3  INTO CR FROM YEAR_ACC WHERE YAST=1 AND YAID=YAID_F;
		
	IF CR >TO_D THEN 
		RETURN 2;
			ELSE
		RETURN 1;
	END IF;
ELSE 
	CLOSE CR_BAL1;
	
	RETURN 1;
END IF;

END IF;


END IF;
	
	
EXCEPTION WHEN NO_DATA_FOUND THEN 
	RETURN 3;
  
END;
/

-- FUNCTION FINAL_BAL
CREATE FUNCTION FINAL_BAL 
(f_acid in VARCHAR2,
f_date in date,
f_enst in number,
f_scid in number) RETURN number
 IS
 
 a number:=0;
 b number:=0;
 AC_N VARCHAR2(30):=NULL;
BEGIN
  if f_acid is null or f_date is null or f_enst is null or f_scid is null  then
  return null;

  end if;
  
 IF F_ENST =1 THEN 
 	IF F_SCID=0 THEN
 		
 		select NVL(SUM(ACC_MOV.AMEQ*DECODE(ACC_MOV.AMTY,1,1,2,-1)),0) into A from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and (entry.enst=1));
 ELSE
  	select nvl(sum(acc_mov.amda),0) , nvl(sum(acc_mov.ammd),0) into a,b from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and (ACC_MOV.AMcr=f_scid) and (entry.enst=1));

 END IF;
 	ELSE 
 		IF F_SCID=0 THEN
 		
 		select NVL(SUM(ACC_MOV.AMEQ*DECODE(ACC_MOV.AMTY,1,1,2,-1)),0) into A from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and  (entry.enst!=3));
 ELSE
 	select nvl(sum(acc_mov.amda),0) , nvl(sum(acc_mov.ammd),0) into a,b from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (acc_mov.acNO LIKE f_acid||'%') and (entry.endo < f_date+1)
and (ACC_MOV.AMcr=f_scid)
 and (entry.enst!=3));
 END IF;
 END IF;
 
 -- select acno into ac_n from account where acid=f_acid;
 IF ABS(A)-ABS(B)!=0 THEN 
  	return 1;
ELSE
  return 0;


  END IF;
  exception when no_data_found then return 0;
  	

END;
/

-- FUNCTION CHK_STO_NO_F1
CREATE FUNCTION CHK_STO_NO_F1(F_KGID IN NUMBER,F_MKID IN NUMBER,F_UKID IN NUMBER,F_TY IN NUMBER)  RETURN  NUMBER IS

CURSOR CHK_STO(UK IN NUMBER) IS 	SELECT  (SUM(NVL(STO_MAS.SMNO,0))+SUM(NVL(STO_MAS.SMHO,0))) 
FROM STO_MAS   WHERE ((STO_MAS.KGID=F_KGID) AND
 (STO_MAS.MKID=F_MKID) AND (STO_MAS.UKID=UK) )
 GROUP BY STO_MAS.KGID,STO_MAS.MKID,STO_MAS.UKID;
 

Y NUMBER;

X NUMBER;
BEGIN


IF F_TY IS NULL   THEN
		RETURN 0;
END IF;


IF F_TY=3 THEN
---------------------------ALL UNI TO MAIN UNI--------------------------
---------------------------ALL UNI TO MAIN UNI--------------------------
	if F_KGID is null OR F_MKID IS NULL OR F_UKID IS NULL   then 
		return 0;
	end if;

FOR CHG_REC IN (SELECT KGID,MKID,UKMS FROM UNI_CHG WHERE KGID=F_KGID AND MKID=F_MKID
ORDER BY UCTY) LOOP
Y:=0;
	OPEN CHK_STO(CHG_REC.UKMS);
	FETCH CHK_STO INTO Y;
	IF (CHK_STO%NOTFOUND) THEN 
		CLOSE CHK_STO;
ELSE
CLOSE CHK_STO;
X:=NVL(X,0)+UNI_CHG_F1(F_KGID,F_MKID,CHG_REC.UKMS,F_UKID,Y,1);
END IF;



END LOOP;


RETURN X;
---------------------------ALL UNI TO MAIN UNI--------------------------
---------------------------ALL UNI TO MAIN UNI--------------------------

END IF;
	

EXCEPTION WHEN NO_DATA_FOUND THEN 
	RETURN 0;
  
END;
/

-- FUNCTION RED_NO
CREATE FUNCTION  RED_NO (NO_V IN NUMBER,CUR_F IN NUMBER )  RETURN VARCHAR2 IS
	T NUMBER;
	S NUMBER;
	F NUMBER;
	
  X NUMBER;
  Y NUMBER;
  Z NUMBER;
  
  A VARCHAR2(256):=NULL;
  B VARCHAR2(1000):=NULL;
  
  N NUMBER;
  CK NUMBER;
  CUR_N VARCHAR2(100);
  CUR_S VARCHAR2(50);
  A_D NUMBER;
  F_D VARCHAR2(256):=NULL;
  N_D NUMBER;
  Z_D NUMBER;
  Z_D2 NUMBER;
BEGIN
	IF NO_V IS NULL  THEN RETURN  NULL;

  END IF;


   
  		Y:=TRUNC(ABS(NO_V),0);
  X:=LENGTH(Y);
  
  
  -- Z_D:=SUBSTR(NO_V,3,1);
   
    
  IF NO_V>Y   THEN 
  	A_D:=ROUND(ABS((NO_V-Y)*100),0);
  	
  	Z_D:=SUBSTR(A_D,1,1);
  	Z_D2:=SUBSTR(A_D,2,1);
  	F_D:=NF_NAM(0,Z_D,Z_D2,1)||NS_NAM(0,Z_D,Z_D2);
  

  END IF;
  
  
  
  ----------------------****************--------------
  
  

  
  N:=0;
  
  LOOP 
  	IF N>4 THEN B:='عفواُ المبلغ تجاوز الحد المسموح بة 
  		اتصل بالشركة المنتجة لزيادة الحد ';
/

-- FUNCTION SYS_REF_F
CREATE FUNCTION SYS_REF_F(F_RMID IN NUMBER,F_RMTY IN VARCHAR2,F_TY IN NUMBER) 
 RETURN  NUMBER  IS

 

NO_E NUMBER;
NEW_NO  NUMBER:=0;
C_SRID NUMBER;
BEGIN

SELECT SRID INTO C_SRID FROM REF_MOV WHERE RMID=F_RMID AND RMTY=F_RMTY ;

  LOOP

    NEW_NO:=SYS_REF_NO(F_RMID,F_RMTY,F_TY);
    IF NEW_NO>0 THEN

   IF F_RMTY='ENT' THEN 

       SELECT COUNT(1) INTO NO_E FROM ENTRY WHERE BKID=F_RMID AND ENID=NEW_NO;
       
      ELSIF F_RMTY='BIL' THEN 
       SELECT COUNT(1) INTO NO_E FROM BIL_MAS WHERE BKID=F_RMID AND BMID=NEW_NO;
       
      ELSIF F_RMTY='STO' THEN 
       SELECT COUNT(1) INTO NO_E FROM STO_MOV_M WHERE SMKID=F_RMID AND SMMID=NEW_NO;
       
      ELSIF F_RMTY='BIF' THEN
      
      IF  C_SRID=71 THEN
      SELECT COUNT(1) INTO NO_E FROM BIL_DAY_M WHERE  BDMID=NEW_NO;
      
      ELSIF  C_SRID=72 THEN
      SELECT COUNT(1) INTO NO_E FROM BIL_DAY_MR WHERE  BDMID=NEW_NO;
      
      ELSE
       NO_E:=0;
      END IF;
       
       
   ELSE
     NO_E:=0;
   END IF;
   
   END IF;

$
/

-- FUNCTION FINAL_BAL_BAK
CREATE FUNCTION FINAL_BAL_BAK( f_acNO in VARCHAR2,f_date in date,f_enst in number,f_scid in number,f_BIID in number,f_YAID in number) RETURN number IS
  a number:=0;
 b number:=0;
 AC_N VARCHAR2(30):=NULL;
BEGIN
  if f_acNO is null or f_date is null or f_enst is null or f_scid is null  or f_BIID is null or f_YAID is null  then
  return null;

  end if;
  
 IF F_ENST =1 THEN 
     IF F_SCID=0 THEN

         
         select NVL(SUM(M.ACC_MOV_BAK.AMEQ*DECODE(M.ACC_MOV_BAK.AMTY,1,1,2,-1)),0) into A from M.ACC_MOV_BAK,M.entry_BAK
       WHERE ((M.ACC_MOV_BAK.ENID=M.entry_BAK.ENID) and (M.ACC_MOV_BAK.biID=M.entry_BAK.BIID) and (M.ACC_MOV_BAK.YAID=M.entry_BAK.YAID)
        and  (M.ACC_MOV_BAK.biID=f_BIID) and (M.ACC_MOV_BAK.YAID=F_YAID) 
 AND (M.ACC_MOV_BAK.BKID=M.entry_BAK.BKID)and (M.ACC_MOV_BAK.acNO LIKE f_acNO||'%')and (M.entry_BAK.endo < f_date+1)
and (M.entry_BAK.enst=1);
 ELSE
      select nvl(sum(M.ACC_MOV_BAK.amda),0) , nvl(sum(M.ACC_MOV_BAK.ammd),0) into a,b from M.ACC_MOV_BAK,M.entry_BAK
       WHERE ((M.ACC_MOV_BAK.ENID=M.entry_BAK.ENID)and (M.ACC_MOV_BAK.biID=M.entry_BAK.BIID) and (M.ACC_MOV_BAK.YAID=M.entry_BAK.YAID)
        and  (M.ACC_MOV_BAK.biID=f_BIID) and (M.ACC_MOV_BAK.YAID=F_YAID)
 AND (M.ACC_MOV_BAK.BKID=M.entry_BAK.BKID)and (M.ACC_MOV_BAK.acNO LIKE f_acNO||'%')and (M.entry_BAK.endo < f_date+1)
and (M.ACC_MOV_BAK.AMcr=f_scid) and (M.entry_BAK.enst=1);

 END IF;
     ELSE 
         IF F_SCID=0 THEN

         
         select NVL(SUM(M.ACC_MOV_BAK.AMEQ*DECODE(M.ACC_MOV_BAK.AMTY,1,1,2,-1)),0) into A from M.ACC_MOV_BAK,M.entry_BAK
       WHERE ((M.ACC_MOV_BAK.ENID=M.entry_BAK.ENID)and (M.ACC_MOV_BAK.biID=M.entry_BAK.BIID) and (M.ACC_MOV_BAK.YAID=M.entry_BAK.YAID)
        and  (M.ACC_MOV_BAK.biID=f_BIID) and (M.ACC_MOV_BAK.YAID=F_YAID)
 AND (M.ACC_MOV_BAK.BKID=M.entry_BAK.BKID)and (M.ACC_MOV_BAK.acNO LIKE f_acNO||'%')and (M.entry_BAK.endo < f_date+1)
and  (M.entry_BAK.enst!=3);
 ELSE
     select nvl(sum(M.ACC_MOV_BAK.amda),0) , nvl(sum(M.ACC_MOV_BAK.ammd),0) into a,b from M.ACC_MOV_BAK,M.entry_BAK
       WHERE ((M.ACC_MOV_BAK.ENID=M.entry_BAK.ENID)and (M.ACC_MOV_BAK.biID=M.entry_BAK.BIID) and (M.ACC_MOV_BAK.YAID=M.entry_BAK.YAID)
        and  (M.ACC_MOV_BAK.biID=f_BIID) and (M.ACC_MOV_BAK.YAID=F_YAID)
 AND (M.ACC_MOV_BAK.BKID=M.entry_BAK.BKID)and (M.ACC_MOV_BAK.acNO LIKE f_acNO||'%') and (M.entry_BAK.endo < f_date+1)
and (M.ACC_MOV_BAK.AMcr=f_scid)
 and (M.entry_BAK.enst!=3);
 END IF;
 END IF;
 
 -- select acno into ac_n from account where acid=f_acNO;
 IF ABS(A)-ABS(B)!=0 THEN 
      return 1;
ELSE
  return 0;


  END IF;
  exception when no_data_found then return 0;
END;
/

-- FUNCTION NF_NAM
CREATE FUNCTION NF_NAM(T IN NUMBER,S IN NUMBER,F IN NUMBER,N IN NUMBER )  RETURN  VARCHAR2 IS

 
A VARCHAR2(100) ;
BEGIN
		if F is null   then return null;

		end if;
IF (F=1 OR F=2)AND (NVL(S,0)+NVL(T,0))=0 AND N=1 THEN
	return null;
end if;


  IF F=0 THEN
 	NULL;
 ELSIF F=1 AND S=1  THEN
 	A:='احد ';
 ELSIF F=1 AND S!=1   THEN
 	A:='واحد ';
 ELSIF F=2 AND S=1 THEN
 	A:='اثنا ';
 	ELSIF F=2 AND S!=1 THEN
 	A:='اثنين ';
 	ELSIF F=3 THEN
 	A:='ثلاثة ';
 	ELSIF F=4 THEN
 	A:='اربعة ';
 	ELSIF F=5 THEN
 	A:='خمسة ';
 	ELSIF F=6 THEN
 	A:='ستة ';
 	ELSIF F=7 THEN
 	A:='سبعة ';
 	ELSIF F=8 THEN
 	A:='ثمانية ';
 	ELSIF F=9 THEN
 	A:='تسعة ';

 	END IF;
 	
 	return A;
END;
/

-- FUNCTION NS_NAM
CREATE FUNCTION NS_NAM(T IN NUMBER,S IN NUMBER,F IN NUMBER )  RETURN  VARCHAR2 IS

 
A VARCHAR2(100) ;
BEGIN
		if S is null OR F IS NULL then return null;

		end if;
		
  IF S=0 THEN
 	return NULL;
 ELSIF S=1 AND F=0 THEN
 	A:='عشرة ';
 	ELSIF S=1 AND F!=0 THEN
 	A:='عشر ';
 	ELSIF S=2 THEN
 	A:='عشرون ';
 	ELSIF S=3 THEN
 	A:='ثلاثون ';
 	ELSIF S=4 THEN
 	A:='اربعون ';
 	ELSIF S=5 THEN
 	A:='خمسون ';
 	ELSIF S=6 THEN
 	A:='ستون ';
 	ELSIF S=7 THEN
 	A:='سبعون ';
 	ELSIF S=8 THEN
 	A:='ثمانون ';
 	ELSIF S=9 THEN
 	A:='تسعون ';

 	END IF;
 	IF S!=1 AND F!=0  THEN A:='و'||A;
  	END IF;
  
 	return A;
END;
/

-- FUNCTION GET_BIL_CON
CREATE FUNCTION   GET_BIL_CON(P_BKID IN VARCHAR2,P_SUID IN VARCHAR2,P_CIID IN NUMBER,P_PKID IN NUMBER) RETURN  VARCHAR2 IS
CON1 VARCHAR2(150):=' ';
V VARCHAR2(100):=NULL;
FLD VARCHAR2(50):=NULL;
ERR NUMBER;
BEGIN
  FOR ST_FL IN (SELECT STID FROM SEQ_MAK WHERE SRID=P_BKID)
  LOOP
      FLD:=NULL;
V:=NULL;
        IF ST_FL.STID=6 THEN
        V:=P_PKID;
ELSIF ST_FL.STID=2 THEN
V:=P_CIID;
ELSIF ST_FL.STID=3 THEN
V:=' '''||P_SUID||''' '; 
ELSE
RAISE_APPLICATION_ERROR(-20004,'  خطاء في التسلسل ');
END IF;
     BEGIN
      SELECT STFN INTO FLD FROM SEQ_TYP WHERE STID=ST_FL.STID;
      EXCEPTION WHEN NO_DATA_FOUND THEN
          
          ERR:=1;
          --RAISE FORM_TRIGGER_FAILURE;
/

-- FUNCTION GET_BIL_ON
CREATE FUNCTION   GET_BIL_ON(P_BKID IN VARCHAR2,P_SUID IN VARCHAR2,P_CIID IN NUMBER,P_PKID IN NUMBER) RETURN  VARCHAR2 IS
CON VARCHAR2(500):=' ';
CON1 VARCHAR2(500):=' ';
V VARCHAR2(100):=NULL;
FLD VARCHAR2(50):=NULL;
ERR NUMBER;
S NUMBER:=0;
SS NUMBER:=3;
BM_NO NUMBER:=0;
BEGIN
--S:=GET_SYS_SETB(P_BKID);
SELECT NVL(SSACID,0),SSACNE INTO S,SS FROM SYS_SET WHERE SSACNO=P_BKID  AND SSID IN (515,516,517,518);    
IF S=4  THEN
CON:=GET_RCOND(P_BKID);

CON1:=' ';
CON1:=GET_BIL_CON(P_BKID,P_SUID,P_CIID,P_PKID);

 BEGIN

EXECUTE IMMEDIATE '  SELECT NVL(MAX(TO_NUMBER(BMNO)),0)  FROM BIL_MAS  WHERE BMNO IS NOT NULL AND  BKID='||SS||' '||CON1 INTO BM_NO; 

EXCEPTION WHEN NO_DATA_FOUND THEN BM_NO:=0;
RETURN BM_NO+1;
END;
RETURN BM_NO+1;

END IF;
 RETURN 0;

END;
/

-- FUNCTION SYS_REF_NO
CREATE FUNCTION SYS_REF_NO(F_RMID IN NUMBER,F_RMTY IN VARCHAR2,F_TY IN NUMBER) 
 RETURN  NUMBER  IS

 
LE_NO NUMBER;

FO_NO VARCHAR2(20):=NULL;
AM  SYS_REF%ROWTYPE ;
RE  REF_MOV%ROWTYPE;

NEW_NO  VARCHAR2(20):=0;

SM_FO VARCHAR2(4):=NULL;
SM_YE VARCHAR2(4):=NULL;
NO_E NUMBER;

CURSOR MOV_CR  IS SELECT * FROM REF_MOV
WHERE RMID=F_RMID AND RMTY=F_RMTY ;

CURSOR REF_CR(ST IN VARCHAR2)  IS SELECT * FROM SYS_REF
WHERE SRID=ST ;
S_T NUMBER;
BEGIN
    
        if F_RMID is null OR F_RMTY IS NULL then return 0;
        end if;
        
    
            IF (NOT MOV_CR%ISOPEN) THEN  
          OPEN MOV_CR;  
        END IF; 
    
      FETCH MOV_CR INTO RE;  
       
       IF  (MOV_CR%NOTFOUND)  THEN 
           CLOSE MOV_CR;
           
       return 0;
                
              
       END IF;
       
--------------------------------***************************--------------------

        
            IF (NOT REF_CR%ISOPEN) THEN  
          OPEN REF_CR(RE.SRID);  
        END IF; 
    
      FETCH REF_CR INTO AM;  
       
       IF  (REF_CR%NOTFOUND)  THEN 
           CLOSE REF_CR;
           
       return 0;
       
       ELSE
       
      
           
     IF F_RMTY='ENT' THEN 
      SELECT NVL(SSACID,2) INTO S_T FROM SYS_SET WHERE SSID=174;
      IF S_T=1 THEN 
      S_T:=F_TY;
      ELSE
      S_T:=1;
      END IF;
    ELSIF F_RMTY='BIL' THEN 
     SELECT NVL(SSACID,2) INTO S_T FROM SYS_SET WHERE SSID=220;
      IF S_T=1 THEN 
      S_T:=F_TY;
      ELSE
      S_T:=1;
      END IF;

    ELSIF F_RMTY='BIF' THEN 
      SELECT NVL(SSACID,2) INTO S_T FROM SYS_SET WHERE SSID=221;
      IF S_T=1 THEN 
      S_T:=F_TY;
      ELSE
      S_T:=1;
      END IF;

    ELSIF F_RMTY='STO' THEN 
      SELECT NVL(SSACID,2) INTO S_T FROM SYS_SET WHERE SSID=412;
      IF S_T=1 THEN 
      S_T:=F_TY;
      ELSE
      S_T:=1;
      END IF;

    ELSE
    
      S_T:=F_TY;
    
    END IF;

        
      --------------------------------***************************--------------------
      
      

     IF S_T=1 THEN 
     NEW_NO:=AM.SRNO+1;

     ELSE
     NEW_NO:=AM.SRNL+1;
     END IF;

    LE_NO:=AM.SRLE;


     IF  LE_NO-TO_NUMBER(LENGTH(NEW_NO))>0  THEN 
    
    
      FOR  X IN (TO_NUMBER(LENGTH(NEW_NO))+1)..LE_NO        LOOP
    
      FO_NO:=FO_NO||'0';
    
     END LOOP;

      --FO_NO:=FO_NO||NEW_NO;

     IF AM.STCO1=1 THEN 
      SM_FO:=AM.SRFO;
     END IF;

      IF AM.STCO2=1 THEN 
      SM_YE:=AM.SRYE;    
      END IF;

    
        NEW_NO:=SM_FO||SM_YE||FO_NO||NEW_NO;
      IF S_T=1 THEN 
      UPDATE SYS_REF SET SRNO=SRNO+1  WHERE SRID=RE.SRID;
      ELSE
      UPDATE SYS_REF SET SRNL=SRNL+1  WHERE SRID=RE.SRID;
      END IF;



      --COMMIT;
       RETURN TO_NUMBER(NEW_NO);

     END IF;

      
     IF AM.STCO1=1 THEN 
      SM_FO:=AM.SRFO;
     END IF;

     IF AM.STCO2=1 THEN 
     SM_YE:=AM.SRYE;    
     END IF;

     NEW_NO:=SM_FO||SM_YE||NEW_NO;

     IF S_T=1 THEN 
     UPDATE SYS_REF SET SRNO=SRNO+1  WHERE SRID=RE.SRID;

     ELSE
     UPDATE SYS_REF SET SRNL=SRNL+1  WHERE SRID=RE.SRID;
     END IF;


    --COMMIT;
    RETURN TO_NUMBER(NEW_NO);
     
    --------------------------------***************************--------------------
   
  
    CLOSE REF_CR;
    CLOSE MOV_CR;
   END IF;         
  
EXCEPTION WHEN NO_DATA_FOUND THEN 
    RETURN 0;
      WHEN OTHERS THEN
      RETURN 0;
      

END;
/

-- FUNCTION G_MX_YAID
CREATE FUNCTION G_MX_YAID(P_BIID IN NUMBER) RETURN NUMBER IS
MX NUMBER;
BEGIN
      IF P_BIID IS NULL THEN
        RETURN NULL;
      END IF;
      
    SELECT NVL(MAX(YAID),0) INTO MX FROM M.YEAR_ACC_BAK WHERE BIID=P_BIID;
    RETURN MX;
    
    EXCEPTION WHEN NO_DATA_FOUND THEN
		RETURN NULL;
		WHEN OTHERS THEN
		RETURN NULL;
	
END;
/

-- FUNCTION CHECK_CONNECT
CREATE FUNCTION check_connect(v_tb varchar2,v_code varchar2,v_link_main varchar2) RETURN number
is



v_sql varchar2(3000);


y number;
 
v_tab_name varchar2(3000);

begin

    
                 v_tab_name    :=v_tb||'@'||v_link_main;
                 
       
                               v_sql:='select count(*) from '|| v_tab_name ||'  where   :B ';
 
                execute  immediate v_sql into y using v_code;
              if y>0 then--1
         return 1;
  else
      return 0;

  end if;
  exception
      when others then
      return 2;
  

   end;
/

-- FUNCTION NT_NAM
CREATE FUNCTION NT_NAM(T IN NUMBER,S IN NUMBER,F IN NUMBER ,N IN NUMBER)  RETURN  VARCHAR2 IS

 
A VARCHAR2(100) ;
BEGIN
		if T is null  then return null;
		ELSIF S IS NULL THEN A:=NF_NAM(0,0,T,N);RETURN A;
			ELSIF F IS NULL THEN A:=NF_NAM(0,T,S,N)||NS_NAM(0,T,S);RETURN A;

		end if;
IF T=0 THEN
 	return NULL;
 ELSIF T=1 THEN
 	A:='مائة ';
 ELSIF T=2 THEN
 	A:='مائتين ';
 ELSIF T=3 THEN
 	A:='ثلاثمائة ';
 ELSIF T=4 THEN
 	A:='اربعمائة ';
 	ELSIF T=5 THEN
 	A:='خمسمائة ';
 ELSIF T=6 THEN
 	A:='ستمائة ';
 ELSIF T=7 THEN
 	A:='سبعمائة ';
 ELSIF T=8 THEN
 	A:='ثمانمائة ';
 	ELSIF T=9 THEN
 	A:='تسعمائة ';

 	END IF;
 	
 	IF (S=0 AND F=0) THEN return A; 

 	END IF;
 	
 	return A||'و';
END;
/

-- FUNCTION GET_SYS_SETB
CREATE FUNCTION GET_SYS_SETB(BK_ID VARCHAR2) RETURN NUMBER IS
SS NUMBER:=0;
BEGIN
IF BK_ID=11 THEN
 SELECT NVL(SSACID,0) INTO SS FROM SYS_SET WHERE SSACNO=BK_ID  AND SSID=505;
 ELSIF BK_ID=1 THEN
 SELECT NVL(SSACID,0) INTO SS FROM SYS_SET WHERE SSACNO=BK_ID  AND SSID=506;
 ELSIF BK_ID=2 THEN
 SELECT NVL(SSACID,0) INTO SS FROM SYS_SET WHERE SSACNO=BK_ID  AND SSID=507;
 
 END IF;
 RETURN SS;
EXCEPTION WHEN NO_DATA_FOUND THEN
RETURN 0; 
END;
/

-- FUNCTION GET_CON1
CREATE FUNCTION GET_CON1(P_BKID IN VARCHAR2,P_SUID IN VARCHAR2,P_CIID IN NUMBER,P_SCID IN NUMBER) RETURN  VARCHAR2 IS
CON1 VARCHAR2(150):=' ';
V VARCHAR2(100):=NULL;
FLD VARCHAR2(50):=NULL;
ERR NUMBER;
BEGIN
  FOR ST_FL IN (SELECT STID FROM SEQ_MAK WHERE SRID=P_BKID)
  LOOP
  	FLD:=NULL;
V:=NULL;
        IF ST_FL.STID=1 THEN
        V:=P_SCID;
ELSIF ST_FL.STID=2 THEN
V:=P_CIID;
ELSIF ST_FL.STID=3 THEN
V:=' '''||P_SUID||''' '; 
--ELSIF ST_FL.STID=4 THEN
--V:=:NEW.SIID; 
--ELSIF ST_FL.STID=5 THEN
--V:=:NEW.PSID;
ELSE
RAISE_APPLICATION_ERROR(-20004,'  ???? ?? ????? ???????-1');
END IF;
 	BEGIN
  	SELECT STFN INTO FLD FROM SEQ_TYP WHERE STID=ST_FL.STID;
  	EXCEPTION WHEN NO_DATA_FOUND THEN
  		
  		ERR:=1;
  		--RAISE FORM_TRIGGER_FAILURE;
/

-- FUNCTION FINAL_BAL_SAV
CREATE FUNCTION FINAL_BAL_sav 
(f_acid in VARCHAR2,
f_date in date,
f_enst in number,
f_scid in number) RETURN number
 IS
 
 a number:=0;
 b number:=0;
 AC_N VARCHAR2(30):=NULL;
BEGIN
  if f_acid is null or f_date is null or f_enst is null or f_scid is null  then
  return null;

  end if;
  
 IF F_ENST =1 THEN 
 	IF F_SCID=0 THEN
 		
 		select NVL(SUM(ACC_MOV.AMEQ*DECODE(ACC_MOV.AMTY,1,1,2,-1)),0) into A from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and (entry.enst=1));
 ELSE
  	select nvl(sum(acc_mov.amda),0) , nvl(sum(acc_mov.ammd),0) into a,b from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and (ACC_MOV.AMcr=f_scid) and (entry.enst=1));

 END IF;
 	ELSE 
 		IF F_SCID=0 THEN
 		
 		select NVL(SUM(ACC_MOV.AMEQ*DECODE(ACC_MOV.AMTY,1,1,2,-1)),0) into A from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and  (entry.enst!=3));
 ELSE
 	select nvl(sum(acc_mov.amda),0) , nvl(sum(acc_mov.ammd),0) into a,b from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID) and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%') and (entry.endo < f_date+1)
and (ACC_MOV.AMcr=f_scid)
 and (entry.enst!=3));
 END IF;
 END IF;
 
 -- select acno into ac_n from account where acid=f_acid;
 IF ABS(A)-ABS(B)!=0 THEN 
  	return 1;
ELSE
  return 0;


  END IF;
  exception when no_data_found then return 0;
  	

END;
/

-- FUNCTION F_SCR
CREATE FUNCTION F_SCR (SCR_ID in number)RETURN
 VARCHAR2 IS
X VARCHAR2(256):=NULL;
bEGIN
	IF SCR_ID IS  NULL THEN 
		RETURN NULL;
	END IF;
	
 select SSNA into X
from SYS_SCR 
where SSID=SCR_ID;


return X;
exception 
when no_data_found then
return NULL; 
WHEN OTHERS THEN 
RETURN NULL;

END;
/

-- FUNCTION SYS_NOTE_F
CREATE FUNCTION SYS_NOTE_F(F_SNID IN NUMBER,F_T IN NUMBER,F_LAN IN NUMBER) 
 RETURN  VARCHAR2 IS

 
NAM VARCHAR2(2000) ;

N NUMBER;

P NUMBER;
NA1 VARCHAR2(300);
NA2 VARCHAR2(300);

BEGIN

	
	if f_SNID is null OR F_T IS NULL then return null;
	end if;
	
	IF F_T=1 THEN 
	
	IF F_SNID=1 THEN
		N:=81;
			
		ELSIF F_SNID IN(11,12) THEN

		N:=79;	
		
		ELSIF F_SNID IN(2,3,4,5,6,7,8,9,10,18,19) THEN

		N:=78;	
		
		ELSE
			SELECT NVL(SNNA,NULL) INTO NAM FROM SYS_NOTE WHERE SNID=F_SNID;
			RETURN NAM;
		

		END IF;

SELECT NVL(SNNA,NULL) INTO NAM FROM SYS_NOTE WHERE SNID=F_SNID;

SELECT NVL(SSACID,1) INTO P FROM SYS_SET WHERE SSID=N;

IF P=1 THEN 
	RETURN NAM;
ELSE
	RETURN NULL;
END IF;

	
		
	END IF;
	
	
------------------------------------------RIGHT	
	IF F_T=2 THEN 
	
	

SELECT NVL(SNH1,NULL),NVL(SND1,NULL) INTO NA1,NA2 FROM SYS_NOTE WHERE SNID=F_SNID;

SELECT NVL(SNS1,1) INTO P FROM SYS_NOTE WHERE SNID=F_SNID;

IF P=1 THEN
	NAM:=NA1||'
	'||NA2;
	 
	RETURN NAM;
ELSE
	RETURN NULL;
END IF;

	
		
	END IF;
------------------------------------------RIGHT
	
	
	------------------------------------------CENTER	
	IF F_T=3 THEN 
	
	

SELECT NVL(SNH2,NULL),NVL(SND2,NULL) INTO NA1,NA2 FROM SYS_NOTE WHERE SNID=F_SNID;

SELECT NVL(SNS2,1) INTO P FROM SYS_NOTE WHERE SNID=F_SNID;

IF P=1 THEN
	NAM:=NA1||'
	'||NA2;
	 
	RETURN NAM;
ELSE
	RETURN NULL;
END IF;

	
		
	END IF;
------------------------------------------CENTER


------------------------------------------LEFT	
	IF F_T=4 THEN 
	
	

SELECT NVL(SNH3,NULL),NVL(SND3,NULL) INTO NA1,NA2 FROM SYS_NOTE WHERE SNID=F_SNID;

SELECT NVL(SNS3,1) INTO P FROM SYS_NOTE WHERE SNID=F_SNID;

IF P=1 THEN
	NAM:=NA1||'
	'||NA2;
	 
	RETURN NAM;
ELSE
	RETURN NULL;
END IF;

	
		
	END IF;
------------------------------------------LEFT


EXCEPTION WHEN NO_DATA_FOUND THEN 
	RETURN NULL;
  
END;
/

-- FUNCTION DAT_FR
CREATE FUNCTION DAT_FR (CDA IN DATE) RETURN DATE IS
BEGIN
  RETURN TO_DATE(TO_CHAR(CDA,'DD-MM-YYYY'),'DD-MM-YYYY');
END;
/

-- FUNCTION FINAL_SAV_BAL
CREATE FUNCTION FINAL_sav_BAL 
(f_acid in VARCHAR2,
f_date in date,
f_enst in number,
f_scid in number) RETURN number
 IS
 
 a number:=0;
 b number:=0;
 AC_N VARCHAR2(30):=NULL;
BEGIN
  if f_acid is null or f_date is null or f_enst is null or f_scid is null  then
  return null;

  end if;
  
 IF F_ENST =1 THEN 
 	IF F_SCID=0 THEN
 		
 		select NVL(SUM(ACC_MOV.AMEQ*DECODE(ACC_MOV.AMTY,1,1,2,-1)),0) into A from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and (entry.enst=1));
 ELSE
  	select nvl(sum(acc_mov.amda),0) , nvl(sum(acc_mov.ammd),0) into a,b from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and (ACC_MOV.AMcr=f_scid) and (entry.enst=1));

 END IF;
 	ELSE 
 		IF F_SCID=0 THEN
 		
 		select NVL(SUM(ACC_MOV.AMEQ*DECODE(ACC_MOV.AMTY,1,1,2,-1)),0) into A from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID)and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%')and (entry.endo < f_date+1)
and  (entry.enst!=3));
 ELSE
 	select nvl(sum(acc_mov.amda),0) , nvl(sum(acc_mov.ammd),0) into a,b from acc_mov,entry
  	 WHERE ((ACC_MOV.ENID=ENTRY.ENID)
 AND (ACC_MOV.BKID=ENTRY.BKID) and (ENTRY.BKID in (16,17,8)) and (acc_mov.acNO LIKE f_acid||'%') and (entry.endo < f_date+1)
and (ACC_MOV.AMcr=f_scid)
 and (entry.enst!=3));
 END IF;
 END IF;
 
 -- select acno into ac_n from account where acid=f_acid;
 IF ABS(A)-ABS(B)!=0 THEN 
  	return 1;
ELSE
  return 0;


  END IF;
  exception when no_data_found then return 0;
  	

END;
/

-- FUNCTION F_SCR_N
CREATE FUNCTION  F_SCR_N (SCR_ID in number,LAN_F IN NUMBER)RETURN
 VARCHAR2 IS
X VARCHAR2(256):=NULL;
bEGIN
	IF SCR_ID IS  NULL THEN 
		RETURN NULL;
	END IF;
	
	IF NVL(LAN_F,1)=1 THEN
	
 select SSNA into X
from SYS_SCR 
where SSID=SCR_ID;

ELSE
select SSNE into X
from SYS_SCR 
where SSID=SCR_ID;
END IF;


return X;
exception 
when no_data_found then
return NULL; 
WHEN OTHERS THEN 
RETURN NULL;

END;
/

-- FUNCTION CHK_CHG_PRI_F
CREATE FUNCTION CHK_CHG_PRI_F(TY IN NUMBER)  RETURN NUMBER  IS

 A NUMBER;
 
BEGIN
	
  
 SELECT NVL(SSACID,1) INTO A FROM SYS_SET WHERE SSID=402;
 
 RETURN A ;
 
 EXCEPTION WHEN NO_DATA_FOUND THEN 
	RETURN 1;
  
END;
/

-- FUNCTION GET_RCOND
CREATE FUNCTION GET_RCOND(BK_ID VARCHAR2) RETURN VARCHAR2 IS
COND VARCHAR2(500):=' ';
BEGIN
--IF SS=4 AND CPY_ST=7  THEN --AND :NEW.ENNO IS NULL ,SS NUMBER,CPY_ST NUMBER

SELECT RCON INTO COND FROM SYS_REF WHERE SRID=BK_ID;
RETURN COND;

--END IF;
EXCEPTION WHEN NO_DATA_FOUND THEN
RETURN ' ';


END;
/

-- FUNCTION DEL_PAR
CREATE FUNCTION  DEL_PAR(F_PAS IN VARCHAR2) RETURN VARCHAR2 IS

  Y VARCHAR2(60);
  Z VARCHAR2(60);
  E VARCHAR2(30);
  F VARCHAR2(30);
  X NUMBER;
  A VARCHAR2(60):='0';
BEGIN

 X:=LENGTH(F_PAS);
 /*<<label_name>>*/
FOR R IN /*REVERSE*/ 1..X LOOP
Z:= SUBSTR (F_PAS,R,1);
 A:=(A+NVL(ASCII(Z),0))*R;

END LOOP /*label_name*/;



RETURN A;
EXCEPTION WHEN OTHERS THEN  RETURN NULL;

END;
/

-- FUNCTION L_NUM
CREATE FUNCTION L_NUM(T IN NUMBER,S IN NUMBER,F IN NUMBER,N IN NUMBER )  RETURN  VARCHAR2 IS

  
A VARCHAR2(100) ;
BEGIN
		if N is null   then return null;

		end if;
	A:=NULL;	
	if (NVL(T,0)+NVL(S,0)+NVL(F,0))>0  then 
	
	
  IF N=0 THEN
 	A:=NULL;
  ELSIF N=1 THEN
 	A:='الف ';
 	ELSIF N=2 THEN
 	A:='مليون ';
 	ELSIF N=3 THEN
 	A:='مليار ';
 	ELSIF N=4 THEN
 	A:='ترليون ';

 	END IF;
 	
   	IF T=2 AND N=1 AND F IS  NULL AND S IS  NULL THEN  A:='الفين ';
 	  END IF;
 	
 	
 	 return A;
  ELSE
  	return null;
 end if;
 	
END;
/

-- FUNCTION GET_NO
CREATE FUNCTION Get_NO (Sql_TXT IN VARCHAR2)  RETURN VARCHAR2 IS
 Val VARCHAR2(300):=NULL;
Begin

Execute Immediate Sql_TXT Into Val;
 RETURN Val;
 
 Exception  
  When No_Data_Found Then
   RETURN 0;
  When Others Then                
   Raise_ApplICation_Error(-20000,'Error  Get_NO');
End;
/

-- FUNCTION GET_NO_IN_SHIPP
CREATE FUNCTION   GET_NO_IN_SHIPP(BMID_F IN NUMBER,KGID_F IN NUMBER,MKID_F IN NUMBER,UKID_F IN NUMBER,BDID_F IN NUMBER,SCID_F IN NUMBER) RETURN NUMBER
 IS
 NO_BD NUMBER:=0;
 NO_R NUMBER:=0;
 SM_SNO NUMBER:=0;
BEGIN
 IF BMID_F IS NULL OR KGID_F IS NULL OR MKID_F IS NULL
 	OR UKID_F IS NULL    OR BDID_F IS NULL   OR SCID_F IS NULL  THEN
 	RETURN 0;

 END IF ;
 --NO_BD:=BDNOR_F(BMID_F,KGID_F,MKID_F,UKID_F,BDID_F);


 SELECT NVL(SUM(SODNO),0) INTO SM_SNO FROM SHIP_ORD_M,SHIP_ORD_D
 WHERE  (SHIP_ORD_M.SOMID=SHIP_ORD_D.SOMID) AND SOMST<=2 AND (OBMID IS NOT NULL AND OBMID=BMID_F)  AND KGID=KGID_F AND
 MKID=MKID_F AND UKID=UKID_F  AND (OBDID IS NOT NULL AND OBDID=BDID_F) AND SHIP_ORD_M.SCID=SCID_F ;
 RETURN SM_SNO;

 EXCEPTION WHEN NO_DATA_FOUND THEN
	RETURN 0;

END;
/

-- PACKAGE STO_INV_DATASOURCE
CREATE PACKAGE  STO_INV_datasource IS
  
 TYPE STO_INV_rec is RECORD (
          SIID  STO_INV_D.SIID%TYPE, 
          KGID  STO_INV_D.KGID%TYPE, 
          MKID   STO_INV_D.MKID%TYPE, 
          UKID   STO_INV_D.UKID%TYPE, 
          SINED   STO_INV_D.SINED%TYPE,
          SINNO   STO_INV_D.SINNO%TYPE,
           SINNOMN   STO_INV_D.SINNOMN%TYPE);
          
 TYPE STO_INV_cur is REF CURSOR RETURN STO_INV_rec ;
 
 /*
 TYPE STO_INV_INS is RECORD (
          SIID  STO_INV_D.SIID%TYPE, 
          KGID  STO_INV_D.KGID%TYPE, 
          MKID   STO_INV_D.MKID%TYPE, 
          UKID   STO_INV_D.UKID%TYPE, 
          SINED   STO_INV_D.SINED%TYPE,
          SINNO   STO_INV_D.SINNO%TYPE ,
          SINNOMN   STO_INV_D.SINNOMN%TYPE );*/
 
  
  type STO_INV_rec_tab is table of STO_INV_rec index by binary_integer; 
 PROCEDURE STO_INV_query(resultstoinv   IN OUT STO_INV_cur , 
          p_STORID  IN NUMBER); 
 PROCEDURE STO_INV_INSERT(resultstoTAB   IN OUT STO_INV_rec_tab);
 END;
/

-- PACKAGE AC_DATA2
CREATE PACKAGE "AC_DATA2"   IS
 TYPE ACC_REC is RECORD(
 --ACID ACC_MOV.ACID%TYPE,
 ACNO ACC_MOV.ACNO%TYPE
-- ,AMEQ ACC_MOV.AMEQ%TYPE
 ,ACNA ACCOUNT.ACNA%TYPE
 ,AMEQ ACC_MOV.AMEQ%TYPE
 );
 
 
 TYPE ACC_cur is REF CURSOR RETURN ACC_REC;
 
 type ACC_tab is table of ACC_rec index by binary_integer;
  PROCEDURE AC_query(AC_res IN OUT ACC_CUR , P_ATID  IN NUMBER, P_AKID  IN NUMBER, D_T  IN DATE
  ); 
  
  END;
/

-- PACKAGE ACC_DATA
CREATE PACKAGE ACC_data IS
 TYPE ACC_REC is RECORD(
 ACNO ACCOUNT.ACNO%TYPE,
 ACNA ACCOUNT.ACNA%TYPE);
 TYPE ACC_cur is REF CURSOR RETURN ACC_REC;
 
 type ACC_tab is table of ACC_rec index by binary_integer;
  PROCEDURE ACC_query(ACC_res IN OUT ACC_CUR, P_ATID  IN NUMBER, P_AKID  IN NUMBER); 
  END;
/

-- PACKAGE DATE_LOV
CREATE package date_lov is

   --  Package     Date_LOV
   --  Version     2.0 Production
   --  Written by  Mark Doran

   last_lov_date         number(2);
   current_lov_date      date;
   date_lov_return_item  varchar2(80);

   lov_title             varchar2(80);
   lov_auto_confirm      boolean;
   lov_auto_skip         boolean;

   weekend_highlight     boolean;
   weekend_day1          number;
   weekend_day2          number;
   
   procedure display_cal(display_date in date);
   procedure date_click;
   procedure get_date (display_date  in date,
                       return_item   in varchar2,
                       v_x_pos       in number   := 0,
                       v_y_pos       in number   := 0,
                       v_title       in varchar2 := 'Date List of Values',
                       v_ok          in varchar2 := 'OK',
                       v_cancel      in varchar2 := 'Cancel',
                       v_highlight   in boolean  := TRUE,
                       v_autoconfirm in boolean  := FALSE,
                       v_autoskip    in boolean  := FALSE);
end;
/

-- PACKAGE BODY DATE_LOV
CREATE package body date_lov is

   --  Package     Date_LOV
   --  Version     2.0 Production
   --  Written by  Mark Doran

   procedure set_day_labels
   is
   begin
      -- if November 8, 1996 is the fifth day of the week, then
      -- display the labels in ISO style with Monday as
      -- the first day of the week
      -- else November 8, 1996 is the sixth day of the week, then
      -- display the labels in American style with Sunday as
      -- the first day of the week

      if to_char(to_date('11/08/1996','mm/dd/yyyy'),'d') = '5' then
         weekend_day1 := 6;
         weekend_day2 := 7;
         copy(to_char(to_date('11/04/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label1');
         copy(to_char(to_date('11/05/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label2');
         copy(to_char(to_date('11/06/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label3');
         copy(to_char(to_date('11/07/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label4');
         copy(to_char(to_date('11/08/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label5');
         copy(to_char(to_date('11/09/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label6');
         copy(to_char(to_date('11/10/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label7');
      else
         weekend_day1 := 1;
         weekend_day2 := 7;
         copy(to_char(to_date('11/03/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label1');
         copy(to_char(to_date('11/04/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label2');
         copy(to_char(to_date('11/05/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label3');
         copy(to_char(to_date('11/06/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label4');
         copy(to_char(to_date('11/07/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label5');
         copy(to_char(to_date('11/08/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label6');
         copy(to_char(to_date('11/09/1996','mm/dd/yyyy'),'Dy'),
              'date_control_block.day_label7');
      end if;
   end set_day_labels;

   procedure display_cal(display_date in date)
   is
      first_date    date;
      first_dow     number;
      last_dom      number;
      loop_begin    number;
      loop_end      number;
      current_date  number;
      day_label     number := 1;
   BEGIN
      current_lov_date := display_date;
      current_date     := to_number(to_char(display_date,'dd'));
      first_date       := to_date('01-'||to_char(display_date,'mon-yyyy'),'dd-mon-yyyy');
      first_dow        := to_number(to_char(first_date,'d'));
      last_dom         := to_number(to_char(last_day(display_date),'dd'));
      copy(to_char(display_date,'fmMonth YYYY'),
           'date_control_block.display_mon_year');

      loop_end := first_dow - 1;

      for i in 1..loop_end loop
         set_item_property('date_button'||to_char(i), displayed, property_false);
      end loop;

      loop_end := last_dom + first_dow - 1;

      for i in first_dow..loop_end loop
         if get_item_property('date_button'||to_char(i), displayed) = 'FALSE' then
            set_item_property('date_button'||to_char(i), displayed, property_true);
         end if;
         copy(to_char(day_label), 'date_button'||to_char(i));
         if day_label = current_date then
            set_item_property('date_button'||to_char(i), visual_attribute, 'date_selected_va');
            last_lov_date := i;
         elsif to_char(to_date(to_char(day_label)||'-'||
         to_char(display_date,'mon-yyyy'),'dd-mon-yyyy'),'d')
         in (weekend_day1,weekend_day2) and weekend_highlight = TRUE then
            set_item_property('date_button'||to_char(i), visual_attribute, 'date_weekend_va');
         else
            set_item_property('date_button'||to_char(i), visual_attribute, 'date_normal_va');
         end if;
         day_label := day_label + 1;
      end loop;

      if last_dom + first_dow <= 37 then
         loop_begin := last_dom + first_dow;
         loop_end   := 37;
         for i in loop_begin..loop_end loop
            set_item_property('date_button'||to_char(i), displayed, property_false);
         end loop;
      end if;
   end display_cal;

   procedure get_date (display_date  in date,
                       return_item   in varchar2,
                       v_x_pos       in number   := 0,
                       v_y_pos       in number   := 0,
                       v_title       in varchar2 := 'Date List of Values',
                       v_ok          in varchar2 := 'OK',
                       v_cancel      in varchar2 := 'Cancel',
                       v_highlight   in boolean  := TRUE,
                       v_autoconfirm in boolean  := FALSE,
                       v_autoskip    in boolean  := FALSE)
   is
      date_window  window;
   begin
      date_window := find_window('date_lov_window');

      -- set date lov window position
      set_window_property(date_window, position, v_x_pos, v_y_pos);

      -- set date lov window title
      set_window_property(date_window, title, v_title);

      -- set OK button label
      set_item_property('date_control_block.ok_button',label,v_ok);

      -- set Cancel button label
      set_item_property('date_control_block.cancel_button',label,v_cancel);

      -- set date lov auto confirm flag
      lov_auto_confirm := v_autoconfirm;

      -- set date lov auto skip flag
      lov_auto_skip := v_autoskip;

      -- set weekend highlight flag
      weekend_highlight := v_highlight;

      date_lov_return_item := return_item;
      set_day_labels;
      display_cal(display_date);
      go_block('date_control_block');
   end get_date;

   procedure date_click
   is
   begin
      if to_char(date_lov.current_lov_date,'d') in (date_lov.weekend_day1, date_lov.weekend_day2) and
      weekend_highlight = TRUE then
         set_item_property('date_button'||to_char(date_lov.last_lov_date),
                           visual_attribute, 'date_weekend_va');
      else
         set_item_property('date_button'||to_char(date_lov.last_lov_date),
                           visual_attribute, 'date_normal_va');
      end if;

      set_item_property(name_in('system.trigger_item'),
                        visual_attribute, 'date_selected_va');
      date_lov.last_lov_date := substr(name_in('system.trigger_item'),
         instr(name_in('system.trigger_item'),'.')+12);

      date_lov.current_lov_date := to_date(name_in(name_in('system.trigger_item')) || '-' ||
                                   to_char(date_lov.current_lov_date,'mon-yyyy'),'dd-mon-yyyy');

      if date_lov.lov_auto_confirm = TRUE then
         copy(to_char(date_lov.current_lov_date), date_lov.date_lov_return_item);
         go_item(date_lov.date_lov_return_item);
         if date_lov.lov_auto_skip = TRUE then
            next_item;
         end if;
      end if;
   end date_click;
end;
/

-- PACKAGE BODY ACC_DATA
CREATE PACKAGE BODY  "ACC_DATA"  IS PROCEDURE 
    ACC_query(ACC_RES  IN OUT ACC_cur ,P_ATID  IN NUMBER ,P_AKID  IN 
    NUMBER) IS 
     X NUMBER;
     BEGIN
     	if  P_AKID is null OR P_ATID IS NULL then  
     		null;
     	else 
     		IF P_AKID=5 THEN 
     			X:=1;
     		ELSE 
     			X:=P_AKID;
     		END IF;
     		
     	IF P_ATID=0 THEN 
       OPEN ACC_RES FOR 
       SELECT ACNO,ACNA
       FROM ACCOUNT
       WHERE ((ACCOUNT.ACST=1)AND (ACCOUNT.AKID=X)AND((ACCOUNT.ATID=2)
       OR ACCOUNT.ACID IN(SELECT ACFN FROM ACCOUNT WHERE (ACCOUNT.ACST=1)AND (ACCOUNT.AKID=X)AND(ACCOUNT.ATID=2))) )
       ORDER BY ACNO;
     	ELSIF P_ATID=1 THEN  
     		OPEN ACC_RES FOR 
       SELECT ACNO,ACNA
       FROM ACCOUNT  WHERE ((ACCOUNT.ACST=1)AND (ACCOUNT.AKID=X)AND((ACCOUNT.ATID=1)
       and ACCOUNT.ACID IN(SELECT ACFN FROM ACCOUNT WHERE (ACCOUNT.ACST=1)AND (ACCOUNT.AKID=X)AND(ACCOUNT.ATID=2))) )
       ORDER BY ACNO;
       ELSE
     		OPEN ACC_RES FOR 
       SELECT ACNO,ACNA
       FROM ACCOUNT
       WHERE ((ACCOUNT.ACST=1)AND (ACCOUNT.AKID=X)AND(ACCOUNT.ATID=2)) 
       ORDER BY ACNO;
     	end if;
     END IF;
     
     
     END; 
    
 END;
/

-- PACKAGE BODY STO_INV_DATASOURCE
CREATE PACKAGE  BODY STO_INV_datasource IS 

     PROCEDURE STO_INV_query(resultstoinv  IN OUT STO_INV_cur,p_STORID  IN NUMBER) IS 
     BEGIN
     	if  p_STORID is null then  
     		null;
     else 
     	
       OPEN resultstoinv FOR 
       SELECT SIID, KGID, MKID, UKID,SMED, SMNO,0 
       FROM STO_MAS
       WHERE SIID= p_STORID  
       ORDER BY KGID; 
     end if;
     
     END; 
    PROCEDURE STO_INV_INSERT(resultstoTAB   IN OUT STO_INV_rec_tab)IS 
     BEGIN
     	NULL;
     	END;
 END;
/

-- PACKAGE BODY AC_DATA2
CREATE PACKAGE BODY "AC_DATA2"    IS PROCEDURE 
     AC_query(AC_RES  IN OUT ACC_cur ,P_ATID  IN NUMBER ,P_AKID  IN NUMBER,D_T  IN DATE

    ) IS 
     X NUMBER;
     BEGIN
     	if  P_AKID is null OR P_ATID IS NULL then  
   		null;
    	else 
     		IF P_AKID=5 THEN 
     			X:=1;
     		ELSE 
     			X:=P_AKID;
     		END IF;
     		
     		
     		
     IF P_ATID=0 THEN 		
     	OPEN AC_RES FOR 
     SELECT ACCOUNT.ACNO, ACCOUNT.ACNA,SUM(AC_DAY2.EQAM)
FROM AC_DAY2, ACCOUNT
WHERE AC_DAY2.ENDO<TO_DATE(TO_CHAR(D_T,'DD-MM-YYYY'), 'DD-MM-YYYY')+1
 AND  (AC_DAY2.ACID=ACCOUNT.ACID AND AKID=X)
GROUP BY ACCOUNT.ACNO, ACCOUNT.ACNA
HAVING SUM(AC_DAY2.EQAM)<>0
ORDER BY ACCOUNT.ACNO
 ;
 
     ELSIF P_ATID=1 THEN 
     	
     	OPEN AC_RES FOR 
     SELECT ACCOUNT.ACNO, ACCOUNT.ACNA,SUM(AC_DAY2.EQAM)
FROM AC_DAY2, ACCOUNT
WHERE AC_DAY2.ENDO<TO_DATE(TO_CHAR(D_T,'DD-MM-YYYY'), 'DD-MM-YYYY')+1
 AND  (AC_DAY2.ACID=ACCOUNT.ACID AND AKID=X AND ATID=1)
GROUP BY ACCOUNT.ACNO, ACCOUNT.ACNA

ORDER BY ACCOUNT.ACNO
 ;
 

     ELSE
     	
	OPEN AC_RES FOR 
     SELECT ACCOUNT.ACNO, ACCOUNT.ACNA,SUM(AC_DAY2.EQAM)
FROM AC_DAY2, ACCOUNT
WHERE AC_DAY2.ENDO<TO_DATE(TO_CHAR(D_T,'DD-MM-YYYY'), 'DD-MM-YYYY')+1
 AND  (AC_DAY2.ACID=ACCOUNT.ACID AND AKID=X AND ATID=2)
GROUP BY  ACCOUNT.ACNO, ACCOUNT.ACNA
HAVING SUM(AC_DAY2.EQAM)<>0
ORDER BY ACCOUNT.ACNO
 ;
     END IF;
     END IF;
     END; 
   
 END;
/