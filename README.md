# ઉમેદવાર એન્ટ્રી · Candidate Entry Portal

A mobile friendly web version of the desktop form `frmCandidateEntry`
(GP2021_Slip). It reads and writes the **same `NP2026` database**, so entries
made here show up in the WinForms app and in the Crystal slip report, and the
other way round.

```
WebPortal/
  server.js        express app + REST API
  db.js            connection pool (resolves the SQL Server TCP port)
  sqlPort.js       SQL Browser (UDP 1434) port lookup
  queries.js       the INSERT / UPDATE statements that write tblSPUmedwar
  config.js        reads cnnSQL + SlipImagePath from the desktop app.config
  auth.js          accounts, bcrypt hashing, signed session cookie
  manage-users.js  command line account admin
  tls.js           self signed certificate, created on first start
  make-cert.js     regenerates that certificate
  certs/           portal.crt + portal.key
  public/          index.html · styles.css · app.js  (no build step)
  uploads/         photos and designs uploaded from a phone or a browser
  test/save.test.js  runs the real save sql inside a rolled back transaction
```

## Running it

```powershell
cd "D:\JagdishGMail\Porject\2025\GP2025\GP2021_Slip\WebPortal"
npm start
```

Then open <https://localhost:4443>. Plain `http://localhost:4050` still works:
it only redirects to https, so a password is never typed into an unencrypted
page.

**From a phone on the same Wi-Fi** open `https://192.168.0.150:4443`. The server
listens on every interface; Windows Firewall has to allow both ports for node
once (run as administrator):

```powershell
New-NetFirewallRule -DisplayName "GP Candidate Portal" -Direction Inbound -Protocol TCP -LocalPort 4443,4050 -Action Allow
```

Until the certificate is trusted on that device the browser shows a warning —
see **HTTPS** below.

## Configuration

Nothing needs editing: the connection string and the slip design path are read
straight from `..\CrystalReportsApplication1\app.config`. Environment variables
override it when needed.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4050` | web port |
| `GP_SQL` | `cnnSQL` from app.config | SQL Server connection string |
| `GP_SQL_PORT` | from SQL Browser, else 1433 | TCP port of the instance |
| `GP_SQL_INSTANCE` | `MSSQLSERVER` | instance to look up |
| `GP_DISTRICTS` | `22,24,25` | same list as `modGen.ValidDist` |
| `GP_SLIP_IMAGE` | `SlipImagePath` from app.config | default slip design |
| `GP_UPLOADS` | `./uploads` | where uploaded photos land |
| `GP_SESSION_HOURS` | `12` | how long a login lasts |
| `GP_SESSION_SECRET` | `.session-secret` file | cookie signing key |
| `GP_HTTPS_PORT` | `4443` | the https port |
| `GP_HTTPS` | `on` | `off` falls back to plain http on `PORT` |
| `GP_TLS_KEY` / `GP_TLS_CERT` | `certs/portal.*` | use your own certificate |
| `GP_CERT_DIR` | `./certs` | where the generated pair is kept |

### Why the port lookup exists

This SQL Server does not listen on 1433 — the desktop app reaches it over
shared memory, and the instance uses a dynamic TCP port (3572 right now). The
node driver only speaks TCP, so `sqlPort.js` asks the SQL Browser service for
the current port at start up. That keeps working after a SQL Server restart
hands the instance a different port.

## What it does

* **Cascade** district → taluka → village, straight from `mstGPList`, limited to
  the districts in `GP_DISTRICTS`.
* **Live voter counts** from `tblVoters` — village total, per ward, ward count —
  and ward names from `mstGPList`.
* **Symbol picker** backed by `tblSymbols`: a searchable grid of all 254 symbols
  with their pictures, drawn from the base64 `SYMBOL` column, so it works even
  for the 29 symbols whose `.png` is missing from the disk. Picking one fills
  the symbol name and path and previews it immediately.
* **Missing symbol files are restored**: when a chosen symbol's
  `SYMBOL_IMAGE_PATH` does not exist, the image is written back out of the
  table to that path so the Crystal report can still resolve it.
* **Photo / design upload** from the phone's camera roll or the PC; the file is
  stored under `uploads/` and its full path goes into the record. A path can
  also be typed by hand (desktop parity) and is previewed from the server disk.
* **Load an existing entry**: type a sarpanch serial and the whole sarpanch
  block loads, with the list of members already entered for it — tap one to edit.
* **બધા સભ્યો માં અપડેટ** writes the sarpanch block onto every member row of
  that serial in one statement. **રિફ્રેશ** re-pulls the sarpanch block and the
  member list from the database.
* **Save** does the same insert-or-update on `tblSPUmedwar` as the desktop form,
  keyed on CPID + SARPANCH_SL + WARD_NO + MEMBER_NO, with the same validation.
  It also stores the image bytes in `SARPANCH_PHOTO` / `SP_SYMBOL` /
  `MEMBER_PHOTO` / `MEMBER_SYMBOL` when it has them, which the desktop form
  reads back for its previews. Image columns are only touched when bytes are
  available, so a photo that lives on another machine is never wiped.
* Dark / light theme, `Ctrl+S` to save, works down to a 375 px wide phone.

### Differences from the desktop form

* After a save the member serial steps on by **+1** on the same ward. The
  desktop form moves to the next ward and copies the ward number into the
  member number instead.
* Gujarati typing uses the device keyboard — there is no automatic
  Gujarati/English keyboard switch per field.
* `Exit` is not needed; `Cancel` is **સભ્ય ક્લિયર**, which clears the member
  block only.

## Tests

```powershell
node test/save.test.js
```

Runs the production INSERT / UPDATE / apply-to-all statements against the live
schema inside a transaction and rolls it back, so the database is left
untouched. It checks row counts, Gujarati round trip and the image columns.

## Accounts and login

Every page and every API call needs a session. Accounts live in
**`tblPortalUsers`**, created automatically on first start.

**The first account** is made in the browser: open <http://localhost:4050/login>
while the table is still empty and the page offers *પહેલો યુઝર બનાવો*. Once one
account exists that screen never appears again.

Afterwards, accounts are managed from the command line — the password is always
typed at the prompt, never on the command line, so it stays out of the shell
history:

```powershell
node manage-users.js list
node manage-users.js add <username> "Full Name"
node manage-users.js passwd <username>
node manage-users.js disable <username>
node manage-users.js enable <username>
```

How it works:

* Passwords are stored as **bcrypt** hashes (cost 11). The plain password is
  never written to the database, the log or the session.
* The session is a **signed cookie** (`gp_sid`, HttpOnly, SameSite=Lax, 12 h).
  There is no server side session store, so restarting the portal does not sign
  everybody out, and a tampered or forged cookie is rejected. The signing key is
  generated on first start into `.session-secret` — keep that file, and it is
  git-ignored. Deleting it signs everyone out.
* Eight failed attempts for one username from one address lock that combination
  for 15 minutes. The failure message is the same for a wrong username and a
  wrong password, so the form cannot be used to discover who has an account.
* `GP_SESSION_HOURS` changes the session length; `GP_SESSION_SECRET` supplies
  the signing key instead of the file.

## HTTPS

The portal serves **https on 4443** and uses the plain http port only to
redirect. On first start it generates a self signed certificate into `certs/`,
valid for 825 days and for this machine's name and addresses — right now
`localhost`, `IISSRV`, `127.0.0.1` and `192.168.0.150`. The session cookie gets
the `Secure` flag automatically when the request came over TLS.

Nobody issued that certificate, so each device shows a warning once. Two ways
round it:

* **Click through** — Chrome: *Advanced → Proceed*. The connection is still
  encrypted; it just is not vouched for.
* **Trust it once**, and the warning is gone for good. On this PC, in an
  administrator PowerShell:

  ```powershell
  Import-Certificate -FilePath "D:\JagdishGMail\Porject\2025\GP2025\GP2021_Slip\WebPortal\certs\portal.crt" -CertStoreLocation Cert:\LocalMachine\Root
  ```

  On a phone, download it from the portal's http port — `http://192.168.0.150:4050/portal.crt`
  — then Android: *Settings → Security → Encryption & credentials → Install a
  certificate → CA certificate*; iPhone: open the file, install the profile,
  then *Settings → General → About → Certificate Trust Settings* and switch it
  on. Only the public certificate is served that way; `portal.key` never leaves
  the server.

If the machine's name or LAN address changes, the certificate no longer matches:

```powershell
node make-cert.js
```

then restart the portal and re-trust the new `certs/portal.crt` on any device
that had the old one. To put your own certificate in instead, point `GP_TLS_KEY`
and `GP_TLS_CERT` at it.

## Security

Keep the portal on the office LAN / VPN and do not forward either port to the
internet. `certs/portal.key` and `.session-secret` are the two files to protect
— both are git-ignored. The SQL credentials stay on the server; the browser only
ever talks to this app.
Disable an account the moment someone leaves: every request re-checks that the
account still exists and is active (cached for a minute), so a disabled or
deleted user is locked out within a minute even though their cookie has not
expired. To sign *everyone* out at once, delete `.session-secret` and restart.
