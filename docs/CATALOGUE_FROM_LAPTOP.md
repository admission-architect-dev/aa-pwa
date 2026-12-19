# Updating the catalogue from a laptop

Why: the live site's free plan can't carry catalogue imports (R144). This script does the same job as
Admin → Universities → Import catalogue and "Show to students", using the same code, but the work runs
on your laptop. It shows a preview first and writes nothing until you type the database name.

## Part 1: create the login (Ibrahim, once, in MongoDB Atlas)

The login may only read and change courses and universities, and add audit log entries. It can't see
users or payments and can't delete anything. The script refuses to run with a stronger login.

1. Open **Database Access** → **Custom Roles** → **Add New Custom Role**. Name it `catalogueImporter`.
2. Add these permissions (Collection Actions), all with database `aa_production`:

   | Actions | Collection |
   |---|---|
   | `find`, `insert`, `update` | `courses` |
   | `find`, `insert`, `update` | `universities` |
   | `insert` | `auditLog` |

   Type the database and collection names every time. An empty box means "everything".
3. Save the role. Open **Database Users** → **Add New Database User**.
   - Password authentication, name `irtaza-catalogue`.
   - **Autogenerate Secure Password**, then copy it somewhere private.
   - Under privileges choose only the custom role `catalogueImporter`. No built-in role.
4. Give Irtaza the password in person or through a password manager's share feature. Never by WhatsApp,
   email or chat, and never in this repository.

To stop access at any time, delete the `irtaza-catalogue` user. Nothing else uses it.

## Part 2: set up the laptop (Irtaza, once)

1. You need this project on your laptop, Node 22.20 or newer, and `pnpm install` done.
2. In the project folder, make a file called `.env.catalogue` with one line:

   ```
   CATALOGUE_DB_URL="mongodb+srv://irtaza-catalogue:<PASSWORD>@<CLUSTER ADDRESS>/aa_production"
   ```

   The cluster address is in Atlas under **Connect** → **Drivers** (Ibrahim can read it out). Keep
   `/aa_production` at the end. Git ignores this file: never commit it, send it or screenshot it.

## Part 3: use it

Before every import, get the latest version and message Ibrahim:

```powershell
git switch main; git pull; pnpm install
```

**Import a file**

```powershell
pnpm catalogue import "C:\Users\you\Documents\UK.xlsx"
```

**Show a whole country to students** (add `--level masters` for one level, or use `hide` to undo)

```powershell
pnpm catalogue show GB
```

What happens:

1. You see the database, the counts (new, changed, unchanged, problems) and the first 20 changes.
2. Rows with problems are skipped. The full list is saved next to your file as `…-problems.csv`.
3. Check the counts. If they look wrong, press Enter: nothing is written.
4. To go ahead, type `aa_production` and press Enter. Progress appears as it works.

## Rules

- One change at a time: never run this while someone imports or shows courses in Admin, or while
  another laptop is importing. The site can't see the laptop's work, so nothing stops a clash.
- If it stops halfway (internet, laptop asleep), run the same command again. It does only what is left.
- An import can't be undone with a button. For a large file, ask Ibrahim for a backup first.
- `Active` in the file decides what students see, exactly as in the Admin import.
- The cost guide can show old figures for a few hours afterwards.
- The script can't check the finder's country list. For a new country, ask an admin to add it in
  Admin → Settings, or students can't filter by it.
- Laptop lost, or password seen by anyone else: tell Ibrahim at once so the login can be deleted.

Every run is in the audit log (Admin → Audit) as "The system", with the login name, the file name and
the counts in its details.
