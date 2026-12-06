#!/usr/bin/env bash
# The optional PDF engine of FuelPro on the VPS (ADR-53): @napi-rs/canvas, so the SERVER draws «تيليجرام PDF» itself and the
# phone sends a few KB instead of the whole file (28 s -> about 2 s on a weak mobile connection).
# Since 0.59.0 the same step also installs the other optional library, @whiskeysockets/baileys («واتساب عبر QR», ADR-55):
# every optional library must be present at the version in package-lock.json, or they are all installed again together.
#   sudo bash /opt/fuelpro/deploy/vps/engine.sh        install it, or check it (run by install.sh and by fuelpro-update)
# Optional and never fatal: without it the browser keeps making the file as before, slower on a weak connection; nothing else changes.
# How: the exact version in package-lock.json is installed into a temporary folder (integrity-checked, --ignore-scripts: nothing from
# the package runs while installing), drawn with there as the service user, and only then put in /opt/fuelpro/node_modules.
# Switch it off without removing it: PDF_ENGINE=off in /etc/fuelpro/fuelpro.env, then  sudo systemctl restart fuelpro.
# Exit status: 0 = the engine works, 1 = it is not available (the reason is printed).
# FUELPRO_ENGINE_CHECK=1: only check what is there, never install or change anything (the test suite uses it: the update runs
# the tests inside /opt/fuelpro, where an install would replace the running server's node_modules; 0.60.1).
set -uo pipefail
APP="${FUELPRO_APP:-/opt/fuelpro}"; RUN_AS="${FUELPRO_USER:-fuelpro}"; ENVF="${FUELPRO_ENV:-/etc/fuelpro/fuelpro.env}"
say() { printf '   %s\n' "$*"; }
# the engine works, but the owner may have switched it off for the service: say so (the check below ignores the switch)
works() { say "$1"; if [ -r "$ENVF" ] && grep -qiE '^[[:space:]]*PDF_ENGINE[[:space:]]*=[[:space:]]*off' "$ENVF"; then say "(PDF_ENGINE=off is set in $ENVF: the server does not use it)"; fi; exit 0; }
cd "$APP" 2>/dev/null || { say "no $APP"; exit 1; }
want=$(node -p "(require('./package.json').optionalDependencies||{})['@napi-rs/canvas']||''" 2>/dev/null)
[ -n "$want" ] || { say "this version does not use the PDF engine"; exit 0; }

# draw one tiny document with the application's own code, as the service user: the proof that the engine works HERE
# (the folder NODE_PATH names is where the engine is looked for besides /opt/fuelpro/node_modules)
TMPH=$(mktemp -d); chmod 755 "$TMPH"; chown "$RUN_AS" "$TMPH" 2>/dev/null || true
cleanup() { rm -rf "$TMPH"; }; trap cleanup EXIT
smoke() {
  local path_extra="${1:-}"
  local cmd=(env -u PDF_ENGINE HOME="$TMPH" TMPDIR="$TMPH" NODE_PATH="$path_extra" node --disable-warning=ExperimentalWarning)
  [ "$(id -un)" = "$RUN_AS" ] || cmd=(sudo -u "$RUN_AS" "${cmd[@]}")
  "${cmd[@]}" -e '
    const P = require(process.argv[1] + "/src/pdfdoc");
    if (!P.available()) { console.error(P.reason()); process.exit(1); }
    P.render({ title: "t", periodText: "t", labels: {}, cols: [{ k: "a", w: 1 }], rows: [["x"]] }, { name: "FuelPro" })
      .then((b) => process.exit(String(b.subarray(0, 4)) === "%PDF" && b.length > 1000 ? 0 : 1), (e) => { console.error(e.message); process.exit(1); });
  ' "$APP" 2>&1 | tail -3 | sed 's/^/   /'
  return "${PIPESTATUS[0]}"
}

have=$(node -p "try{require('$APP/node_modules/@napi-rs/canvas/package.json').version}catch(e){''}" 2>/dev/null)
# the other optional libraries that are missing or at another version than package.json asks
stale=$(node -e "const o=require('./package.json').optionalDependencies||{},out=[];for(const[k,v]of Object.entries(o)){let h='';try{h=require('$APP/node_modules/'+k+'/package.json').version}catch(e){}if(h!==v)out.push(k)}console.log(out.join(' '))" 2>/dev/null)
qr() { local v; v=$(node -p "try{require('$APP/node_modules/@whiskeysockets/baileys/package.json').version}catch(e){''}" 2>/dev/null); [ -n "$v" ] && say "WhatsApp QR library $v: installed"; }
if [ "${FUELPRO_ENGINE_CHECK:-}" = "1" ] && [ "$have" = "$want" ]; then
  qr; [ -n "$stale" ] && say "not installed yet: $stale (the next real run installs it)"
  if smoke; then works "PDF engine $have: working"; fi
  say "PDF engine $have is installed but does not work here (see above)"; exit 1
fi
[ "${FUELPRO_ENGINE_CHECK:-}" = "1" ] && { say "PDF engine not installed (check only: nothing was changed)"; exit 1; }
if [ "$have" = "$want" ] && [ -z "$stale" ]; then
  qr
  if smoke; then works "PDF engine $have: working"; fi
  say "PDF engine $have is installed but does not work here (see above): «تيليجرام PDF» stays on the browser's way"; exit 1
fi

command -v npm >/dev/null || { say "npm not found: the PDF engine is not installed (optional)"; exit 1; }
say "installing the optional libraries: PDF engine @napi-rs/canvas $want${stale:+ and $stale} (about 50 MB, once)"
cp package.json package-lock.json "$TMPH/" || exit 1
( cd "$TMPH" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error ) \
  || { say "could not download the engine (no internet?): skipped, nothing was changed"; exit 1; }
chmod -R a+rX "$TMPH/node_modules"
if ! smoke "$TMPH/node_modules"; then say "the engine does not work on this machine ($(uname -m)): skipped, nothing was changed"; exit 1; fi
rm -rf "$APP/node_modules.new" "$APP/node_modules.old"
mv "$TMPH/node_modules" "$APP/node_modules.new" || exit 1
[ -d "$APP/node_modules" ] && mv "$APP/node_modules" "$APP/node_modules.old"
mv "$APP/node_modules.new" "$APP/node_modules" && rm -rf "$APP/node_modules.old"
chown -R root:root "$APP/node_modules" 2>/dev/null || true; chmod -R go-w "$APP/node_modules"
qr
if smoke; then works "PDF engine $want installed and working: the server now draws «تيليجرام PDF» (within a minute, no restart needed)"; fi
say "installed, but it does not work from $APP/node_modules (see above)"; exit 1
