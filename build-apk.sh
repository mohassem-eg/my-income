set -e
SDK=/workspace/android-sdk
BT=$SDK/build-tools/android-14
JAR=$SDK/platforms/android-34/android.jar
LIBS=$(ls /workspace/libs/*.jar | tr '\n' ':')
JH=/workspace/jdk17
SRC=/workspace/myincome
PRJ=/workspace/myincome-android
OUT=/workspace/build-out
rm -rf $OUT && mkdir -p $OUT/gen $OUT/classes $OUT/dex

# 1. the web files, exactly as the APK bundles them
rm -rf $PRJ/assets/www && mkdir -p $PRJ/assets/www
cd $SRC
for f in $(git ls-files); do
  case "$f" in
    *.sql|sql*.html|dev/*|tests/*|download/*) continue;;
  esac
  mkdir -p "$PRJ/assets/www/$(dirname "$f")"
  cp "$f" "$PRJ/assets/www/$f"
done
# uncommitted working-tree changes are the build (git ls-files covers tracked paths only)
cp app.js $PRJ/assets/www/app.js
cp update.js $PRJ/assets/www/update.js
cp index.html $PRJ/assets/www/index.html
cp version.json $PRJ/assets/www/version.json
cp sw.js $PRJ/assets/www/sw.js
cp $PRJ/android.js $PRJ/assets/www/android.js
python3 - <<'PY'
p='/workspace/myincome-android/assets/www/index.html'; s=open(p).read()
if 'android.js' not in s:
    s=s.replace('<script src="app.js?v=', '<script src="android.js?v=1"></script>\n<script src="app.js?v=',1)
    open(p,'w').write(s)
print('www files', len(__import__('os').listdir('/workspace/myincome-android/assets/www')))
PY

# 2. resources
cd $PRJ
$BT/aapt2 compile --dir res -o $OUT/res.zip
$BT/aapt2 link -o $OUT/base.apk -I $JAR --manifest AndroidManifest.xml -A assets --java $OUT/gen --min-sdk-version 24 --target-sdk-version 34 $OUT/res.zip

# 3. code
# A Java error used to be swallowed by a pipe, and the build went on to package a
# dex with no app classes at all: the phone then opened and closed at once.
# The compile now stops the build.
$JH/bin/javac -encoding UTF-8 -source 17 -target 17 -classpath "$JAR:$LIBS" -d $OUT/classes \
  src/com/myidea/income/MainActivity.java $OUT/gen/com/myidea/income/R.java > $OUT/javac.log 2>&1 || {
    grep -v "^Note:" $OUT/javac.log | head -20
    echo "BUILD FAILED: MainActivity.java did not compile"
    exit 1
  }
find $OUT/classes -name '*.class' > $OUT/classes.txt
$BT/d8 --lib $JAR --min-api 24 --output $OUT/dex $(cat $OUT/classes.txt) /workspace/libs/*.jar

# 4. package and sign
cd $OUT/dex && zip -q $OUT/base.apk classes.dex
cd $OUT && $BT/zipalign -f 4 base.apk aligned.apk
# The signing password is read from a local file that is never committed, so a
# source zip handed to anyone carries no secret.
PASSFILE=/workspace/my-income-bundle/keystore-pass.txt
KPASS=$(cat "$PASSFILE")
$BT/apksigner sign --ks /workspace/my-income-bundle/my-income-upload.keystore --ks-key-alias my-income \
  --ks-pass pass:"$KPASS" --key-pass pass:"$KPASS" --out /downloads/my-income-2.15.13-com.myidea.income.apk aligned.apk
$BT/apksigner verify --print-certs /downloads/my-income-2.15.13-com.myidea.income.apk | head -4

# 5. refuse to ship a dex that is missing any class from the jars it was built
#    against. The list is derived from the actual dependency set (libs/*.jar), not
#    from a hand-kept list of names, so a class that d8 drops can never ship.
CHK=$(mktemp -d)
cd "$CHK" && unzip -qo /downloads/my-income-2.15.13-com.myidea.income.apk classes.dex
"$BT/dexdump" -f classes.dex 2>/dev/null | sed -n "s/.*Class descriptor  : 'L\(.*\);'/\1/p" | sort -u > have.txt
: > want.txt
for J in /workspace/libs/*.jar; do
  unzip -Z1 "$J" 2>/dev/null | grep '\.class$' | sed 's/\.class$//' >> want.txt
done
sort -u want.txt -o want.txt
MISSING=$(comm -23 want.txt have.txt | grep -v '^META-INF' | head -20)
WANTN=$(wc -l < want.txt)
HAVEN=$(wc -l < have.txt)
if [ -n "$MISSING" ]; then
  echo "DEX CHECK FAILED — $WANTN jar classes, $HAVEN in the dex. Missing (first 20):"
  echo "$MISSING" | sed 's/^/  /'
  exit 1
fi
echo "dex check: all $WANTN classes from the dependency jars are in the packaged dex ($HAVEN total)"
# the dependency check above says nothing about our own classes: assert the
# launcher activity itself is inside the packaged dex.
if ! grep -q "^com/myidea/income/MainActivity$" "$CHK/have.txt"; then
  echo "BUILD FAILED: MainActivity is not in the packaged dex - this APK would open and close at once"
  exit 1
fi
WEBF=$(find $PRJ/assets/www -type f | wc -l)
if [ "$WEBF" -lt 35 ]; then
  echo "BUILD FAILED: only $WEBF web files were packed"
  exit 1
fi
OURS=$(grep -c "^com/myidea/income/" "$CHK/have.txt")
echo "app check: MainActivity is in the dex, $OURS of our classes, $WEBF web files packed"
$BT/aapt2 dump badging /downloads/my-income-2.15.13-com.myidea.income.apk 2>/dev/null | head -1
rm -rf "$CHK"
ls -l /downloads/my-income-2.15.13-com.myidea.income.apk
