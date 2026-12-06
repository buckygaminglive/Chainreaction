# Forced alignment of each voice take against its own script line (word start + length), for
# the word-by-word captions. Windows speech recognition gets a grammar holding only that exact
# sentence, so it can only answer with those words; GetAudioForWordRange then says where each
# word sits in the file. Words the recognizer can't spell (FiveM, EMS) go in as sounds
# ("five em", "e m s") and are merged back to one caption word by audio/plan.js.
#   powershell -ExecutionPolicy Bypass -File audio/align.ps1   -> build/voice/align.json
param([string]$Build = (Join-Path $PSScriptRoot '..\build'))
Add-Type -AssemblyName System.Speech
$culture = [System.Globalization.CultureInfo]::GetCultureInfo('en-US')
$voice = Get-Content (Join-Path $PSScriptRoot '..\voice.json') -Raw | ConvertFrom-Json
$out = [ordered]@{}
foreach ($l in $voice.lines) {
    # caption words -> spoken tokens
    $words = @(($l.text -replace '[^A-Za-z0-9'' ]', ' ').Split(' ', [StringSplitOptions]::RemoveEmptyEntries))
    $spoken = @()
    $owner = @()
    for ($i = 0; $i -lt $words.Count; $i++) {
        $w = $words[$i]
        $say = switch -regex ($w) {
            '^FiveM$' { @('five', 'em') }
            '^EMS$' { @('e', 'm', 's') }
            default { @($w.ToLower()) }
        }
        foreach ($s in $say) { $spoken += $s; $owner += $i }
    }
    $gb = New-Object System.Speech.Recognition.GrammarBuilder
    $gb.Culture = $culture
    $gb.Append(($spoken -join ' '))
    $r = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)
    $r.LoadGrammar((New-Object System.Speech.Recognition.Grammar($gb)))
    $r.InitialSilenceTimeout = [TimeSpan]::FromSeconds(3)
    $r.EndSilenceTimeout = [TimeSpan]::FromSeconds(1)
    $r.SetInputToWaveFile((Resolve-Path (Join-Path $Build "voice\sapi\$($l.id).wav")).Path)
    $res = $null
    try { $res = $r.Recognize() } catch { }
    $items = @()
    if ($res -and $res.Words.Count -eq $spoken.Count) {
        for ($k = 0; $k -lt $res.Words.Count; $k++) {
            $a = $res.GetAudioForWordRange($res.Words[$k], $res.Words[$k])
            $items += [ordered]@{ token = $spoken[$k]; word = $owner[$k]; t = [math]::Round($a.AudioPosition.TotalSeconds, 3); d = [math]::Round($a.Duration.TotalSeconds, 3) }
        }
        Write-Output ("{0}  aligned {1} tokens, confidence {2:N2}" -f $l.id, $items.Count, $res.Confidence)
    } else {
        Write-Output ("{0}  NOT aligned (plan.js will spread the words by syllables)" -f $l.id)
    }
    $out[$l.id] = [ordered]@{ words = $words; tokens = $items }
    $r.Dispose()
}
$out | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 (Join-Path $Build 'voice\align.json')
