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
$JH/bin/javac -encoding UTF-8 -source 17 -target 17 -classpath "$JAR:$LIBS" -d $OUT/classes \
  src/com/myidea/income/MainActivity.java $OUT/gen/com/myidea/income/R.java 2>&1 | grep -v "^Note:" || true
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
  --ks-pass pass:"$KPASS" --key-pass pass:"$KPASS" --out /downloads/my-income-2.15.0-com.myidea.income.apk aligned.apk
$BT/apksigner verify --print-certs /downloads/my-income-2.15.0-com.myidea.income.apk | head -4
ls -l /downloads/my-income-2.15.0-com.myidea.income.apk
