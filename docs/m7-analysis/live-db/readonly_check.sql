REM =====================================================================
REM  MAS live database - READ-ONLY health and structure check
REM  * Only SELECT statements. No INSERT/UPDATE/DELETE/DDL/PLSQL calls.
REM  * SET TRANSACTION READ ONLY: Oracle itself rejects any change.
REM  * No names, no passwords, no balances per customer: counts only.
REM  * You type the user name and password yourself at the prompt.
REM =====================================================================
SET ECHO OFF
SET FEEDBACK OFF
SET VERIFY OFF
SET HEADING ON
SET PAGESIZE 200
SET LINESIZE 200
SET TRIMSPOOL ON
WHENEVER SQLERROR CONTINUE

REM Login happens before this script starts: SQL*Plus asks for
REM "Enter user-name:"  -> type  YOUR_USER@MAS
REM "Enter password:"   -> typed by you, hidden

SET TRANSACTION READ ONLY;

SPOOL C:\Users\user\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\scratch-workspaces\3685ff98-9e64-4eb4-9692-3cfe0851c262\ce2f2570-48ee-4e66-afc2-558c2c1ee139\scratch-2026-11-24-b95113\ORACLE-ANALYSIS\live-db\readonly_check_output.txt

PROMPT ==== 1. Server and session
SELECT banner FROM v$version;
SELECT TO_CHAR(SYSDATE,'YYYY-MM-DD HH24:MI:SS') server_time FROM dual;

PROMPT ==== 2. Objects by type and status
SELECT object_type, status, COUNT(*) n FROM user_objects GROUP BY object_type, status ORDER BY object_type, status;

PROMPT ==== 3. Invalid objects
SELECT object_type, object_name FROM user_objects WHERE status <> 'VALID' ORDER BY object_type, object_name;

PROMPT ==== 4. Objects changed since the last export (2026-11-26)
SELECT object_type, object_name, TO_CHAR(last_ddl_time,'YYYY-MM-DD HH24:MI') last_ddl
FROM user_objects WHERE last_ddl_time > TO_DATE('2026-11-26','YYYY-MM-DD') ORDER BY last_ddl_time;

PROMPT ==== 5. Disabled constraints and triggers
SELECT table_name, constraint_type, status, COUNT(*) n FROM user_constraints WHERE status <> 'ENABLED' GROUP BY table_name, constraint_type, status;
SELECT trigger_name, table_name, status FROM user_triggers WHERE status <> 'ENABLED';

PROMPT ==== 6. Largest segments (MB)
SELECT * FROM (SELECT segment_name, segment_type, ROUND(bytes/1048576,1) mb FROM user_segments ORDER BY bytes DESC) WHERE ROWNUM <= 15;

PROMPT ==== 7. Row counts of the core tables
SELECT 'ENTRY' t, COUNT(*) n FROM entry
UNION ALL SELECT 'ACC_MOV', COUNT(*) FROM acc_mov
UNION ALL SELECT 'MAC_BIL_M', COUNT(*) FROM mac_bil_m
UNION ALL SELECT 'MAC_BIL_D', COUNT(*) FROM mac_bil_d
UNION ALL SELECT 'MAC_MOV_M', COUNT(*) FROM mac_mov_m
UNION ALL SELECT 'MAC_MOV_D', COUNT(*) FROM mac_mov_d
UNION ALL SELECT 'STO_MOV_M', COUNT(*) FROM sto_mov_m
UNION ALL SELECT 'CUSTOMERS', COUNT(*) FROM customers
UNION ALL SELECT 'ACCOUNT', COUNT(*) FROM account;

PROMPT ==== 8. Latest station data
SELECT TO_CHAR(MAX(mbmdo),'YYYY-MM-DD') last_bill_date, MAX(mbmid) last_bill_no FROM mac_bil_m;
SELECT mbmst status, COUNT(*) n FROM mac_bil_m GROUP BY mbmst;
SELECT TO_CHAR(MAX(mmmdo),'YYYY-MM-DD') last_reading_date FROM mac_mov_m;
SELECT mmdst status, COUNT(*) n FROM mac_mov_d GROUP BY mmdst;

PROMPT ==== 9. Unposted vouchers (blockers of the closing) by kind and month
SELECT bkid, TO_CHAR(endo,'YYYY-MM') month, COUNT(*) n FROM entry WHERE enst = 2 GROUP BY bkid, TO_CHAR(endo,'YYYY-MM') ORDER BY 2, 1;
SELECT enst, COUNT(*) n FROM entry GROUP BY enst;

PROMPT ==== 10. Closing state of the active year
SELECT yaid, yast, TO_CHAR(yasd,'YYYY-MM-DD') starts, TO_CHAR(yaed,'YYYY-MM-DD') ends,
       TO_CHAR(la_cl1,'YYYY-MM-DD') trading_closed, TO_CHAR(la_cl2,'YYYY-MM-DD') pl_closed, TO_CHAR(la_cl3,'YYYY-MM-DD') bs_closed
FROM year_acc WHERE yast = 1;
SELECT bina, MAX(TO_CHAR(bido,'YYYY-MM-DD')) last_run FROM bal_inf GROUP BY bina;

PROMPT ==== 11. Integrity checks (counts only)
SELECT 'credit lines without bill' chk, COUNT(*) n FROM mac_bil_d d WHERE NOT EXISTS (SELECT 1 FROM mac_bil_m m WHERE m.mbmid = d.mbmid)
UNION ALL SELECT 'readings pointing to missing bill', COUNT(*) FROM mac_mov_d d WHERE d.mbmid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM mac_bil_m m WHERE m.mbmid = d.mbmid)
UNION ALL SELECT 'final bills without entry', COUNT(*) FROM mac_bil_m m WHERE m.mbmst = 1 AND NOT EXISTS (SELECT 1 FROM entry e WHERE e.bkid = 10 AND e.enid = m.enid)
UNION ALL SELECT 'readings waiting for a bill', COUNT(*) FROM mac_mov_d WHERE mmdst = 2
UNION ALL SELECT 'entry lines without header', COUNT(*) FROM acc_mov a WHERE NOT EXISTS (SELECT 1 FROM entry e WHERE e.bkid = a.bkid AND e.enid = a.enid);
SELECT COUNT(*) unbalanced_posted_entries FROM (
  SELECT a.bkid, a.enid FROM acc_mov a, entry e
  WHERE e.bkid = a.bkid AND e.enid = a.enid AND e.enst = 1
  GROUP BY a.bkid, a.enid
  HAVING ROUND(SUM(a.ameq * DECODE(a.amty,1,1,2,-1)),2) <> 0);

PROMPT ==== 12. Stock on hand per store (quantity only)
SELECT siid, SUM(smno) qty, SUM(smho) reserved FROM sto_mas GROUP BY siid;

PROMPT ==== 13. Users (counts only) and logons in the last 7 days
SELECT sust status, COUNT(*) n FROM sys_usr GROUP BY sust;
SELECT uaty kind, COUNT(*) n FROM usr_arc WHERE uado > SYSDATE - 7 GROUP BY uaty;

PROMPT ==== done
SPOOL OFF
ROLLBACK;
EXIT
