# Database backups (production)

The free Atlas M0 database has **no backups of its own** (risk R108). Every night at 02:00 Pakistan time, GitHub makes an encrypted copy of the whole production database, including uploaded files and signed forms. Each copy is kept for **30 days**. The job is `.github/workflows/backup-db.yml`, and the script is `scripts/db-backup.mts`.

Each copy is locked with a passphrase that only the owner holds. **Without the passphrase no copy can be opened, by anyone, including us.** Keep it in the password manager and somewhere offline, such as printed in the office safe.

## Set up (once)

Done on 14 Dec 2026: user `aa-backup` in project `aa-pwa-production`, both secrets set, first run and a practice restore succeeded. Check the project name at the top of Atlas before adding the user: a user made in `aa-staging` can't sign in to production ("bad auth").

1. **A read-only database user.** In Atlas → project `aa-pwa-production` → **Database Access → Add New Database User**:
   - username `aa-backup`, password **Autogenerate** (save it in the password manager);
   - **Built-in Role / Specific Privileges: `read` on `aa_production`** (read only, so the backup job can never change data);
   - **Add User**.
2. **Its link.** Take the production link and change the user and password to `aa-backup` and its password. It still ends in `/aa_production?…`.
3. **A passphrase.** Make one and save it in the password manager as "AA backup passphrase":

   ```powershell
   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
   ```

4. **GitHub secrets.** In `admission-architect-dev/aa-pwa` → **Settings → Secrets and variables → Actions → New repository secret**:
   - `BACKUP_MONGODB_URI`: the `aa-backup` link;
   - `BACKUP_PASSPHRASE`: the passphrase.
5. **First run.** GitHub → **Actions → Back up database → Run workflow**. It takes about 2 minutes. The log ends with `Backed up aa_production: … collections, … documents`, and the run page lists the copy under **Artifacts**.

## Check it's working

Once a week, open **Actions → Back up database**. Every night should show a green tick. GitHub emails whoever set up the schedule when a run fails.

GitHub stops scheduled jobs after **60 days without any change to the repository**. If that happens, click **Enable workflow** on that page.

Storage: a free GitHub organisation has 500 MB of artifact storage, shared by everything. Thirty nightly copies must fit: check the copy's size on the run page and tell the developer when one copy passes about 12 MB.

## Restore

Practise this once a month on a test database, so it's routine before it's needed.

1. On the run page, download the artifact and unzip it. You get one `.aabk` file.
2. Decide where to restore:
   - **A practice run or an investigation:** an empty test database, e.g. `aa_restore_check` on the staging cluster, or `aa_dev` locally.
   - **Production after data loss:** `aa_production` itself. Stop and agree this with the developer first, because `--replace` overwrites the current data in every collection the copy holds.
3. In PowerShell, in the `aa-pwa` folder, set the target and the passphrase. They stay on your computer:

   ```powershell
   $env:RESTORE_MONGODB_URI = "PASTE-TARGET-DATABASE-LINK"; $env:BACKUP_PASSPHRASE = "PASTE-PASSPHRASE"
   ```

4. Restore. Name the target database exactly, or it refuses:

   ```powershell
   node scripts/db-backup.mts restore "C:\path\to\file.aabk" --confirm-db aa_restore_check
   ```

   It refuses to write into collections that already hold data. Add `--replace` only when overwriting is intended.
5. Build the indexes on that environment (`docs/DEPLOY_CHECKLIST.md`).

"Can't open the backup" means the passphrase is wrong or the file is damaged. Try the copy from the night before.

## Limits

- A restore only re-creates collections that hold documents. Empty collections come back when the sync-indexes job runs, so compare the **document** total with the backup log, not the collection count.
- A copy is a snapshot read over a minute or two, not a single instant. Changes made during that minute may be half in.
- Indexes aren't in the copy: the sync-indexes job rebuilds them.
- The restore script holds the whole copy in memory. That's fine for hundreds of megabytes; move to Atlas Flex backups well before that.
- Anyone with both a copy and the passphrase can read all student data. The passphrase never goes into chat, code or email.
