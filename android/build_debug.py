"""Offline Android development build with JDK 17+ and Android SDK 35."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
import os
import re
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent
os.chdir(root)
sdk_path = os.getenv('ANDROID_HOME') or os.getenv('ANDROID_SDK_ROOT')
if not sdk_path:
    raise SystemExit('Set ANDROID_HOME to the SDK directory before building.')
sdk = Path(sdk_path).resolve()
bt = sdk / 'build-tools/35.0.0'
jar = sdk / 'platforms/android-35/android.jar'
src = Path('app/src/main')
exe = '.exe' if os.name == 'nt' else ''
aapt = bt / ('aapt2' + exe)
align = bt / ('zipalign' + exe)
if not jar.exists() or not aapt.exists():
    raise SystemExit('Install Android SDK Platform 35 and Build Tools 35.0.0.')
config = Path('app/build.gradle').read_text(encoding='utf8')
def setting(name):
    return re.search(r"(?m)^\s*"+name+r"\s+'?([\w.]+)", config).group(1)
package = setting('applicationId') + setting('applicationIdSuffix')
out = Path('build')
out.mkdir(exist_ok=True)
dest = out/'SaTa-Rush-debug.apk'
key = out/'local-debug.p12'
libs = sorted(Path('app/libs').glob('*.jar'))
def call(*args):
    run([str(arg) for arg in args], check=True)
def signer(*args):
    call('java', '-jar', bt/'lib/apksigner.jar', *args)

with TemporaryDirectory(dir=out) as temp:
    work = Path(temp)
    classes, dex = work/'classes', work/'dex'
    classes.mkdir()
    dex.mkdir()
    call('java','-m','jdk.compiler/com.sun.tools.javac.Main','-source','8','-target','8',
         '-Xlint:-options','-bootclasspath',os.pathsep.join(map(str,[jar,bt/'core-lambda-stubs.jar'])),
         '-cp',os.pathsep.join(map(str,libs)),'-d',classes,*sorted((src/'java').rglob('*.java')))
    call('java','-cp',bt/'lib/d8.jar','com.android.tools.r8.D8','--release','--lib',jar,
         '--min-api',setting('minSdk'),'--output',dex,*sorted(classes.rglob('*.class')),*libs)
    ns = 'http://schemas.android.com/apk/res/android'
    ET.register_namespace('android',ns)
    manifest = ET.parse(src/'AndroidManifest.xml')
    manifest.getroot().set('package',package)
    xml = work/'AndroidManifest.xml'
    manifest.write(xml,encoding='utf-8',xml_declaration=True)
    compiled, unsigned, aligned = work/'resources.zip', work/'unsigned.apk', work/'aligned.apk'
    call(aapt,'compile','--dir',src/'res','-o',compiled)
    call(aapt,'link','-o',unsigned,'-I',jar,'--manifest',xml,'-A',src/'assets',
         '--min-sdk-version',setting('minSdk'),'--target-sdk-version',setting('targetSdk'),
         '--version-code',setting('versionCode'),'--version-name',setting('versionName'),compiled)
    with ZipFile(unsigned,'a',ZIP_DEFLATED) as apk:
        for f in dex.glob('*.dex'):
            apk.write(f,f.name)
        service = 'META-INF/services/org.slf4j.spi.SLF4JServiceProvider'
        with ZipFile(next(f for f in libs if 'slf4j-nop' in f.name)) as nop:
            apk.writestr(service,nop.read(service))
    call(align,'-f','4',unsigned,aligned)
    # Standard development-only credentials. Each checkout makes a new local key.
    if not key.exists():
        call('keytool','-genkeypair','-keystore',key,'-alias','androiddebugkey',
             '-storetype','PKCS12','-storepass','android','-keypass','android',
             '-dname','CN=Android Debug,O=Android,C=US','-keyalg','RSA','-validity','10000')
    signer('sign','--ks',key,'--ks-pass','pass:android','--v4-signing-enabled','false',
           '--out',dest,aligned)
    signer('verify','--verbose',dest)
    call(align,'-c','4',dest)
    with ZipFile(dest) as apk:
        assert apk.testzip() is None and 'classes.dex' in apk.namelist()
        for item in (src/'assets').rglob('*'):
            if item.is_file() and not item.name.startswith('.'):
                assert apk.read(item.relative_to(src).as_posix()) == item.read_bytes(), item
    print('Verified game assets, signature and alignment:', dest, package)
