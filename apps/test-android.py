"""Drives the Android app on a throwaway phone (an emulator on GitHub) and takes pictures."""
import os, re, subprocess, sys, time

APP = 'com.levi.leveling'
shots = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
os.makedirs(shots, exist_ok=True)

def adb(*args, binary=False):
    out = subprocess.run(['adb', *args], capture_output=True, timeout=120).stdout
    return out if binary else out.decode('utf-8', 'replace')
def shell(command): return adb('shell', command)
def shot(name):
    with open(os.path.join(shots, name + '.png'), 'wb') as file: file.write(adb('exec-out', 'screencap', '-p', binary=True))
def words():
    shell('uiautomator dump /sdcard/ui.xml')
    return ' | '.join(re.findall(r'(?:text|content-desc)="([^"]+)"', shell('cat /sdcard/ui.xml')))
def until(text, seconds=90):
    end = time.time() + seconds
    while time.time() < end:
        seen = words()
        if re.search(text, seen, re.I): return seen
        time.sleep(3)
    shot('failed'); raise SystemExit(f'Never saw {text!r}. On screen: {words()[:900]}')
def ok(what): print('OK   ' + what)

try:
    shell('settings put global hide_error_dialogs 1')  # the test phone is slow; its own warnings would cover the app
    adb('install', '-r', sys.argv[1])
    shell(f'am start -W -n {APP}/.MainActivity')
    print(until('sign in')); time.sleep(2); shot('1-sign-in'); ok('opens the sign-in page of the website')

    shell(f'am start -a android.intent.action.VIEW -n {APP}/.MainActivity --es page "https://example.com"'); time.sleep(4)
    assert 'Example Domain' not in words(); ok('never opens another website inside')

    prefs = '<map><string name="morning">00:01</string><string name="night"></string></map>'
    shell(f"run-as {APP} sh -c 'mkdir -p shared_prefs'")
    subprocess.run(['adb', 'shell', f"run-as {APP} sh -c 'cat > shared_prefs/reminders.xml'"], input=prefs.encode(), check=True)
    shell(f'am force-stop {APP}'); shell(f'pm grant {APP} android.permission.POST_NOTIFICATIONS')
    shell(f'run-as {APP} am broadcast --user 0 -a morning -n {APP}/.Reminders'); time.sleep(4)
    notes = shell('dumpsys notification --noredact')
    assert 'Good morning' in notes, 'the reminder did not show'; ok('shows a reminder')
    assert APP in shell('dumpsys alarm'), 'the next reminder is not planned'; ok('plans the next reminder')

    shell('cmd connectivity airplane-mode enable'); shell('svc wifi disable'); shell('svc data disable'); time.sleep(4)
    shell(f'pm clear {APP}'); shell(f'am start -W -n {APP}/.MainActivity')
    until('offline'); shot('2-offline'); ok('says so when there is no internet')
    shell('cmd connectivity airplane-mode disable'); shell('svc wifi enable'); shell('svc data enable')
    until('sign in', 120); ok('comes back by itself when the internet is back')

    crashes = [line for line in adb('logcat', '-d').splitlines() if 'AndroidRuntime: Process: ' + APP in line]  # other apps on the test phone crash too
    assert not crashes, crashes; ok('no crash')
finally:
    with open(os.path.join(shots, 'log.txt'), 'w', encoding='utf-8') as file: file.write(adb('logcat', '-d'))
