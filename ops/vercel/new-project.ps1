# One-time set-up of the production project on a new Vercel account (R144, 17 Dec 2026).
#
# What it does, using Vercel's own API and the GitHub CLI (no new packages):
#   1. Asks for the new account's Vercel token (hidden) and saves it as the
#      GitHub secret VERCEL_TOKEN for the deploy workflow.
#   2. Creates the empty project "aa-pwa" (Next.js, NOT linked to GitHub).
#   3. Adds the production settings. Keys are asked for one by one and never
#      shown; AUTH_SECRET is made here. JOB_SECRET is made here and copied to
#      the clipboard once, so you can save it in your password manager.
#   4. Prints the two IDs (not secret) that go into the deploy workflow.
#
# Run from the repository folder:   powershell -ExecutionPolicy Bypass -File ops\vercel\new-project.ps1
# Safe to run again: an existing project is reused and settings are overwritten.

$ErrorActionPreference = "Stop"
$api = "https://api.vercel.com"

function Read-Hidden([string]$prompt) {
  $secure = Read-Host $prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function New-RandomSecret {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

$token = Read-Hidden "New Vercel token (hidden)"
if ($token.Length -lt 20) { throw "That doesn't look like a Vercel token." }
$headers = @{ Authorization = "Bearer $token" }

# The account's own team (every Vercel account has one, even on Hobby).
$user = (Invoke-RestMethod -Uri "$api/v2/user" -Headers $headers).user
$teamId = $user.defaultTeamId
if (-not $teamId) { $teamId = ((Invoke-RestMethod -Uri "$api/v2/teams" -Headers $headers).teams | Select-Object -First 1).id }
if (-not $teamId) { throw "Couldn't find the account's team." }
Write-Host "Signed in to Vercel as $($user.username)."

# 1. Deploy key for GitHub (sent to gh through stdin, never printed).
$token | gh secret set VERCEL_TOKEN --repo admission-architect-dev/aa-pwa
Write-Host "Saved VERCEL_TOKEN in GitHub."

# 2. The project, without a Git connection.
$project = $null
try { $project = Invoke-RestMethod -Uri "$api/v9/projects/aa-pwa?teamId=$teamId" -Headers $headers } catch { $project = $null }
if (-not $project) {
  $body = @{ name = "aa-pwa"; framework = "nextjs" } | ConvertTo-Json
  $project = Invoke-RestMethod -Method Post -Uri "$api/v11/projects?teamId=$teamId" -Headers $headers -ContentType "application/json" -Body $body
  Write-Host "Created project aa-pwa."
} else {
  Write-Host "Project aa-pwa already exists; reusing it."
}

function Set-Setting([string]$key, [string]$value, [bool]$sensitive) {
  if ([string]::IsNullOrWhiteSpace($value)) { Write-Host "  skipped $key (empty)"; return }
  $body = @{ key = $key; value = $value; type = $(if ($sensitive) { "sensitive" } else { "encrypted" }); target = @("production") } | ConvertTo-Json
  Invoke-RestMethod -Method Post -Uri "$api/v10/projects/$($project.id)/env?teamId=$teamId&upsert=true" -Headers $headers -ContentType "application/json" -Body $body | Out-Null
  Write-Host "  set $key"
}

# 3. Settings. Plain ones first (not secret), then keys.
Write-Host "`nPlain settings:"
Set-Setting "APP_ENV" "production" $false
Set-Setting "APP_URL" "https://theadmissionarchitect.com" $false
Set-Setting "TRUST_PROXY_HOPS" "1" $false
Set-Setting "MONGODB_DB" "aa_production" $false
Set-Setting "EMAIL_FROM" "Admission Architect <no-reply@theadmissionarchitect.com>" $false
Set-Setting "STUDENT_SIGN_UP" "open" $false
Set-Setting "NEXT_PUBLIC_TURNSTILE_SITE_KEY" (Read-Host "Turnstile SITE key (public, shown)") $false
Set-Setting "GOOGLE_CLIENT_ID" (Read-Host "Google client ID (public, shown)") $false
Set-Setting "DAILY_DOMAIN" (Read-Host "Daily domain, e.g. something.daily.co (shown; Enter to skip)") $false

Write-Host "`nNew random secrets:"
Set-Setting "AUTH_SECRET" (New-RandomSecret) $true
$jobSecret = New-RandomSecret
Set-Setting "JOB_SECRET" $jobSecret $true
Set-Clipboard -Value $jobSecret
$jobSecret = $null
Read-Host "JOB_SECRET is on your clipboard. Paste it into your password manager now, then press Enter"
Set-Clipboard -Value " "

Write-Host "`nKeys (paste each one; nothing is shown):"
Set-Setting "MONGODB_URI" (Read-Hidden "MongoDB link for aa_production") $true
Set-Setting "GROQ_API_KEY" (Read-Hidden "Groq API key") $true
Set-Setting "RESEND_API_KEY" (Read-Hidden "Resend API key") $true
Set-Setting "TURNSTILE_SECRET_KEY" (Read-Hidden "Turnstile SECRET key") $true
Set-Setting "GOOGLE_CLIENT_SECRET" (Read-Hidden "Google client secret") $true
Set-Setting "DAILY_API_KEY" (Read-Hidden "Daily API key") $true

$token = $null
$headers = $null
Write-Host "`nDone. Send these two IDs to the developer (they are not secret):"
Write-Host "  VERCEL_ORG_ID     = $teamId"
Write-Host "  VERCEL_PROJECT_ID = $($project.id)"
