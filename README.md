# DBMS Practice App

Interactive MySQL 8.0 SQL coding practice platform with **34 hands-on questions** covering:
- **Normalization** (1NF → 2NF → 3NF)
- **Stored Procedures & Variables** (`IN`, `OUT`, `INOUT`, `SELECT ... INTO`, nested blocks)
- **Control Flow** (`IF...ELSEIF`, `CASE`, `WHILE`, `REPEAT...UNTIL`, `LOOP...LEAVE`)
- **Cursors & Error Handling** (`DECLARE CURSOR`, `CONTINUE HANDLER FOR NOT FOUND`, `EXIT HANDLER FOR SQLEXCEPTION`)
- **Stored Functions** (`DETERMINISTIC`, `READS SQL DATA`)
- **Views** (`JOIN`, `GROUP BY`, `DISTINCT`)
- **Triggers** (`BEFORE INSERT`, `SIGNAL SQLSTATE '45000'`)

## Vercel Environment Variables
- `MYSQL_URL`: MySQL 8 connection URI
- `MYSQL_SSL`: `true` (if SSL required)
- `SMTP_USER` & `SMTP_PASS` (e.g. Gmail App Password) or `RESEND_API_KEY` for 4-digit Email OTP sign-in
- `OTP_SECRET`: Random secret string for signing OTP tokens
