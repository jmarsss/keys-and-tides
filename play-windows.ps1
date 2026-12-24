# Windows launcher: serves the game on this PC only and opens it in your normal browser. The server keeps running until you sign out, so the link keeps working.
# Needs nothing installed. Use -ServeOnly to just run the server (Ctrl+C stops it).
param([switch]$ServeOnly)
$root = $PSScriptRoot; $url = 'http://localhost:8123/'
$mime = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.png'='image/png'; '.glb'='model/gltf-binary'; '.flac'='audio/flac' }
$server = New-Object System.Net.HttpListener; $server.Prefixes.Add($url)
try { $server.Start() } catch { if (-not $ServeOnly) { Start-Process $url }; exit }   # already running: just open another tab
if (-not $ServeOnly) { Start-Process $url }
try {
  while ($true) {
    $next = $server.GetContextAsync()
    while (-not $next.Wait(500)) { }
    $c = $next.Result
    try {
      $rel = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/'); if (-not $rel) { $rel = 'index.html' }
      $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel)); $c.Response.Headers.Add('Cache-Control', 'no-store')
      if ($file.StartsWith("$root\") -and -not $file.StartsWith("$root\.git") -and [IO.File]::Exists($file)) {
        $bytes = [IO.File]::ReadAllBytes($file); $type = $mime[[IO.Path]::GetExtension($file).ToLower()]
        $c.Response.ContentType = if ($type) { $type } else { 'application/octet-stream' }
        $c.Response.ContentLength64 = $bytes.Length; $c.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else { $c.Response.StatusCode = 404 }
    } catch {} finally { try { $c.Response.Close() } catch {} }
  }
} finally { $server.Stop() }