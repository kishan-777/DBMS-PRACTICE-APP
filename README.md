# DBMS Practice App (Chitkara ST-2 Prep)

Interactive SQL & MySQL 8.0 practice platform covering all **34 ST-2 Exam Coding Questions**:
- **Normalization** (1NF → 2NF → 3NF)
- **Stored Procedures & Variables** (`IN`, `OUT`, `INOUT`, `SELECT ... INTO`, nested blocks)
- **Control Flow** (`IF...ELSEIF`, `CASE`, `WHILE`, `REPEAT...UNTIL`, `LOOP...LEAVE`)
- **Cursors & Error Handling** (`DECLARE CURSOR`, `CONTINUE HANDLER FOR NOT FOUND`, `EXIT HANDLER FOR SQLEXCEPTION`)
- **Stored Functions** (`DETERMINISTIC`, `READS SQL DATA`)
- **Views** (`JOIN`, `GROUP BY`, `DISTINCT`)
- **Triggers** (`BEFORE INSERT`, `SIGNAL SQLSTATE '45000'`)

## Run Locally with MySQL 8.0 (MySQL Workbench)
```bash
npm install
npm run dev:full
```
Open `http://localhost:5173`, enter your local MySQL `root` password in the **Set MySQL Password** modal (saved locally in `.mysql_config.json`, gitignored).

## Build for Vercel
```bash
npm run build
```
Deploy to Vercel or push to GitHub directly (`dist/` output).
