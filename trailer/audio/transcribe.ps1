# Intelligibility check for voice takes: Windows dictation transcribes each WAV (16 kHz mono
# 16-bit, made by audio/check-voice.js) and prints what it heard. Desktop dictation is weak, so
# compare voices and takes against each other rather than reading the score as absolute.
#   powershell -ExecutionPolicy Bypass -File audio/transcribe.ps1 <wav> [<wav> ...]
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Files)
Add-Type -AssemblyName System.Speech
$culture = [System.Globalization.CultureInfo]::GetCultureInfo('en-US')
foreach ($f in $Files) {
    $r = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)
    $r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
    $r.SetInputToWaveFile((Resolve-Path $f).Path)
    $parts = @()
    for ($i = 0; $i -lt 50; $i++) {
        # Recognize() returns null on silence and throws once the file is used up
        try { $res = $r.Recognize() } catch { break }
        if ($res) { $parts += $res.Text }
    }
    $r.Dispose()
    Write-Output ("{0}`t{1}" -f [IO.Path]::GetFileNameWithoutExtension($f), ($parts -join ' '))
}
