Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms
Add-Type -Name NativeConsole -Namespace Win32 -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
'@

$consolePtr = [Win32.NativeConsole]::GetConsoleWindow()
if ($consolePtr -ne [IntPtr]::Zero) { [Win32.NativeConsole]::ShowWindow($consolePtr, 0) | Out-Null }

foreach ($extraPath in @("C:\Program Files\nodejs", "$env:APPDATA\npm", "$env:LOCALAPPDATA\Programs\nodejs")) {
    if ((Test-Path $extraPath) -and ($env:PATH -notlike "*$extraPath*")) {
        $env:PATH = "$extraPath;$env:PATH"
    }
}

$ProjectDir = "C:\Users\teebe\.gemini\antigravity\scratch\sheriff-of-nottingham"
$CrestPath  = Join-Path $ProjectDir "public\assets\sheriff-crest.jpg"
$IconPath   = Join-Path $ProjectDir "public\assets\sheriff-crest.ico"

[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Sheriff of Nottingham Online - Launcher"
        Width="520" Height="480"
        WindowStartupLocation="CenterScreen"
        ResizeMode="CanMinimize"
        Background="#16110D"
        FontFamily="Segoe UI, Leelawadee UI, Tahoma">
    <Window.Resources>
        <Style TargetType="Button" x:Key="GoldBtn">
            <Setter Property="Background" Value="#D4A03E"/>
            <Setter Property="Foreground" Value="#1C1204"/>
            <Setter Property="FontWeight" Value="Bold"/>
            <Setter Property="FontSize" Value="14"/>
            <Setter Property="Padding" Value="14,10"/>
            <Setter Property="BorderThickness" Value="0"/>
            <Setter Property="Cursor" Value="Hand"/>
            <Setter Property="Template">
                <Setter.Value>
                    <ControlTemplate TargetType="Button">
                        <Border x:Name="border" Background="{TemplateBinding Background}" CornerRadius="10" Padding="{TemplateBinding Padding}">
                            <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                        </Border>
                        <ControlTemplate.Triggers>
                            <Trigger Property="IsMouseOver" Value="True">
                                <Setter TargetName="border" Property="Background" Value="#EBC065"/>
                            </Trigger>
                            <Trigger Property="IsEnabled" Value="False">
                                <Setter TargetName="border" Property="Opacity" Value="0.45"/>
                            </Trigger>
                        </ControlTemplate.Triggers>
                    </ControlTemplate>
                </Setter.Value>
            </Setter>
        </Style>
        <Style TargetType="Button" x:Key="DarkBtn">
            <Setter Property="Background" Value="#2C221A"/>
            <Setter Property="Foreground" Value="#F6EFE2"/>
            <Setter Property="FontWeight" Value="SemiBold"/>
            <Setter Property="FontSize" Value="13"/>
            <Setter Property="Padding" Value="12,10"/>
            <Setter Property="BorderBrush" Value="#5E4629"/>
            <Setter Property="BorderThickness" Value="1"/>
            <Setter Property="Cursor" Value="Hand"/>
            <Setter Property="Template">
                <Setter.Value>
                    <ControlTemplate TargetType="Button">
                        <Border x:Name="border" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="10" Padding="{TemplateBinding Padding}">
                            <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                        </Border>
                        <ControlTemplate.Triggers>
                            <Trigger Property="IsMouseOver" Value="True">
                                <Setter TargetName="border" Property="Background" Value="#3D2F23"/>
                            </Trigger>
                            <Trigger Property="IsEnabled" Value="False">
                                <Setter TargetName="border" Property="Opacity" Value="0.45"/>
                            </Trigger>
                        </ControlTemplate.Triggers>
                    </ControlTemplate>
                </Setter.Value>
            </Setter>
        </Style>
        <Style TargetType="Button" x:Key="DangerBtn">
            <Setter Property="Background" Value="#8E1C1C"/>
            <Setter Property="Foreground" Value="#FFFFFF"/>
            <Setter Property="FontWeight" Value="SemiBold"/>
            <Setter Property="FontSize" Value="13"/>
            <Setter Property="Padding" Value="12,9"/>
            <Setter Property="BorderThickness" Value="0"/>
            <Setter Property="Cursor" Value="Hand"/>
            <Setter Property="Template">
                <Setter.Value>
                    <ControlTemplate TargetType="Button">
                        <Border x:Name="border" Background="{TemplateBinding Background}" CornerRadius="10" Padding="{TemplateBinding Padding}">
                            <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
                        </Border>
                        <ControlTemplate.Triggers>
                            <Trigger Property="IsMouseOver" Value="True">
                                <Setter TargetName="border" Property="Background" Value="#B72525"/>
                            </Trigger>
                        </ControlTemplate.Triggers>
                    </ControlTemplate>
                </Setter.Value>
            </Setter>
        </Style>
    </Window.Resources>

    <Border Margin="14" CornerRadius="16" Background="#201913" BorderBrush="#9C7430" BorderThickness="1.5" Padding="20">
        <Grid>
            <Grid.RowDefinitions>
                <RowDefinition Height="Auto"/>
                <RowDefinition Height="Auto"/>
                <RowDefinition Height="Auto"/>
                <RowDefinition Height="Auto"/>
                <RowDefinition Height="*"/>
                <RowDefinition Height="Auto"/>
            </Grid.RowDefinitions>

            <!-- Header -->
            <StackPanel Grid.Row="0" Orientation="Horizontal" VerticalAlignment="Center" Margin="0,0,0,14">
                <Border Width="62" Height="62" CornerRadius="31" BorderBrush="#E6B95C" BorderThickness="2" Margin="0,0,14,0">
                    <Border.Background>
                        <ImageBrush x:Name="CrestBrush" Stretch="UniformToFill"/>
                    </Border.Background>
                </Border>
                <StackPanel VerticalAlignment="Center">
                    <TextBlock Text="ผู้ตรวจการแห่งนอตทิงแฮม" FontSize="20" FontWeight="Bold" Foreground="#FFD573"/>
                    <TextBlock Text="Sheriff of Nottingham • Online Server Launcher" FontSize="12" Foreground="#B6A692" Margin="0,2,0,0"/>
                </StackPanel>
            </StackPanel>

            <!-- Status Badges -->
            <Border Grid.Row="1" Background="#15100C" CornerRadius="10" BorderBrush="#3B2E22" BorderThickness="1" Padding="12" Margin="0,0,0,12">
                <StackPanel>
                    <TextBlock x:Name="TxtServerStatus" Text="⏳ กำลังเปิดเซิร์ฟเวอร์เกม (Port 3000)..." Foreground="#E6B95C" FontSize="13" Margin="0,0,0,4"/>
                    <TextBlock x:Name="TxtTunnelStatus" Text="⏳ กำลังสร้างลิงก์ออนไลน์ผ่าน Cloudflare..." Foreground="#B6A692" FontSize="13"/>
                </StackPanel>
            </Border>

            <!-- Public URL Box -->
            <Border Grid.Row="2" Background="#120E0A" CornerRadius="10" BorderBrush="#9C7430" BorderThickness="1" Padding="10" Margin="0,0,0,12">
                <Grid>
                    <Grid.RowDefinitions>
                        <RowDefinition Height="Auto"/>
                        <RowDefinition Height="Auto"/>
                    </Grid.RowDefinitions>
                    <TextBlock Grid.Row="0" Text="ลิงก์ออนไลน์สำหรับส่งให้เพื่อน:" FontSize="11.5" Foreground="#B6A692" Margin="0,0,0,4"/>
                    <TextBox x:Name="TxtPublicUrl" Grid.Row="1" Text="กำลังรอรับลิงก์จาก Cloudflare..."
                             IsReadOnly="True" Background="Transparent" BorderThickness="0"
                             Foreground="#FFD573" FontSize="13.5" FontWeight="SemiBold"/>
                </Grid>
            </Border>

            <!-- Action Buttons -->
            <Grid Grid.Row="3" Margin="0,0,0,12">
                <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="10"/>
                    <ColumnDefinition Width="*"/>
                </Grid.ColumnDefinitions>
                <Button x:Name="BtnCopy" Grid.Column="0" Style="{StaticResource GoldBtn}" Content="📋 คัดลอกลิงก์ส่งเพื่อน" IsEnabled="False"/>
                <Button x:Name="BtnOpen" Grid.Column="2" Style="{StaticResource DarkBtn}" Content="🌐 เปิดหน้าเกมในเบราว์เซอร์" IsEnabled="False"/>
            </Grid>

            <!-- Mini Log -->
            <TextBox x:Name="TxtLog" Grid.Row="4" IsReadOnly="True" VerticalScrollBarVisibility="Auto"
                     Background="#120E0A" Foreground="#9B8C7A" BorderBrush="#33271D" BorderThickness="1"
                     FontFamily="Consolas" FontSize="11" TextWrapping="Wrap" Padding="8" Margin="0,0,0,12"/>

            <!-- Bottom Bar -->
            <Grid Grid.Row="5">
                <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                </Grid.ColumnDefinitions>
                <TextBlock Grid.Column="0" Text="เปิดหน้าต่างนี้ค้างไว้ระหว่างเล่นเกม" VerticalAlignment="Center" Foreground="#8C7B68" FontSize="11.5"/>
                <Button x:Name="BtnStop" Grid.Column="1" Style="{StaticResource DangerBtn}" Content="🛑 ปิดเซิร์ฟเวอร์และออก"/>
            </Grid>
        </Grid>
    </Border>
</Window>
"@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$window = [Windows.Markup.XamlReader]::Load($reader)

if (Test-Path $CrestPath) {
    $bmp = New-Object System.Windows.Media.Imaging.BitmapImage
    $bmp.BeginInit()
    $bmp.UriSource = New-Object System.Uri($CrestPath)
    $bmp.CacheOption = [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad
    $bmp.EndInit()
    $window.FindName("CrestBrush").ImageSource = $bmp
}
if (Test-Path $IconPath) {
    $window.Icon = New-Object System.Windows.Media.Imaging.BitmapImage (New-Object System.Uri($IconPath))
}

$TxtServerStatus = $window.FindName("TxtServerStatus")
$TxtTunnelStatus = $window.FindName("TxtTunnelStatus")
$TxtPublicUrl    = $window.FindName("TxtPublicUrl")
$BtnCopy         = $window.FindName("BtnCopy")
$BtnOpen         = $window.FindName("BtnOpen")
$BtnStop         = $window.FindName("BtnStop")
$TxtLog          = $window.FindName("TxtLog")

$script:ServerProc        = $null
$script:TunnelProc        = $null
$script:PublicUrl         = ""
$script:ServerReady       = $false
$script:ServerFailed      = $false
$script:AutoOpenedBrowser = $false
$script:ServerOutLog      = Join-Path $env:TEMP "sheriff_server_out_$PID.log"
$script:ServerErrLog      = Join-Path $env:TEMP "sheriff_server_err_$PID.log"
$script:TunnelLogFile     = Join-Path $env:TEMP "sheriff_cloudflared_$PID.log"
$script:PublicUrlFile     = Join-Path $env:TEMP "sheriff_public_url.txt"

function Append-Log($msg) {
    $TxtLog.AppendText("$msg`r`n")
    $TxtLog.ScrollToEnd()
}

function Cleanup-OldInstances {
    Remove-Item $script:PublicUrlFile -Force -ErrorAction SilentlyContinue
    try { taskkill /F /IM cloudflared.exe /T 2>$null | Out-Null } catch {}

    try {
        $netstatLines = netstat -ano 2>$null | Select-String ':3000\s+.*LISTENING\s+(\d+)'
        foreach ($m in $netstatLines) {
            $oldPid = [int]$m.Matches[0].Groups[1].Value
            if ($oldPid -gt 0 -and $oldPid -ne $PID) {
                Append-Log "Closing old process on port 3000 (PID $oldPid)..."
                taskkill /PID $oldPid /T /F 2>$null | Out-Null
            }
        }
    } catch {}

    try {
        Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*sheriff-of-nottingham*launcher.ps1*' } |
            ForEach-Object { taskkill /PID $_.ProcessId /T /F 2>$null | Out-Null }
    } catch {}

    Remove-Item "$env:TEMP\sheriff_cloudflared*.log", "$env:TEMP\sheriff_server*.log" -Force -ErrorAction SilentlyContinue
}

function Stop-AllProcesses {
    if ($script:TunnelProc -and -not $script:TunnelProc.HasExited) {
        try { taskkill /PID $script:TunnelProc.Id /T /F 2>$null | Out-Null } catch {}
    }
    try { taskkill /F /IM cloudflared.exe /T 2>$null | Out-Null } catch {}
    if ($script:ServerProc -and -not $script:ServerProc.HasExited) {
        try { taskkill /PID $script:ServerProc.Id /T /F 2>$null | Out-Null } catch {}
    }
    Remove-Item $script:PublicUrlFile, $script:TunnelLogFile, $script:ServerOutLog, $script:ServerErrLog -Force -ErrorAction SilentlyContinue
}

$window.Add_Loaded({
    # Force-show and focus the WPF window even if parent shell passed SW_HIDE / SW_SHOWMINNOACTIVE
    try {
        $hwnd = (New-Object System.Windows.Interop.WindowInteropHelper($window)).Handle
        if ($hwnd -ne [IntPtr]::Zero) {
            [Win32.NativeConsole]::ShowWindow($hwnd, 9) | Out-Null
            [Win32.NativeConsole]::ShowWindow($hwnd, 5) | Out-Null
            [Win32.NativeConsole]::SetForegroundWindow($hwnd) | Out-Null
        }
        $window.WindowState = 'Normal'
        $window.Activate() | Out-Null
    } catch {}

    Append-Log "[0/2] Cleaning up any previous stuck sessions..."
    Cleanup-OldInstances

    Append-Log "[1/2] Starting Node.js game server on port 3000..."
    try {
        $nodeCmd = (Get-Command node -ErrorAction Stop).Source
        $script:ServerProc = Start-Process -FilePath $nodeCmd `
            -ArgumentList "server/index.js" `
            -WorkingDirectory $ProjectDir `
            -WindowStyle Hidden `
            -RedirectStandardOutput $script:ServerOutLog `
            -RedirectStandardError $script:ServerErrLog `
            -PassThru
    } catch {
        $script:ServerFailed = $true
        $TxtServerStatus.Text = "❌ ไม่พบโปรแกรม Node.js หรือรันเซิร์ฟเวอร์ไม่สำเร็จ"
        $TxtServerStatus.Foreground = "#EF5350"
        Append-Log "ERROR starting Node.js: $_"
        return
    }

    Append-Log "[2/2] Launching Cloudflare Quick Tunnel..."
    try {
        $psiTunnel = New-Object System.Diagnostics.ProcessStartInfo
        $psiTunnel.FileName = "cmd.exe"
        $psiTunnel.Arguments = "/c npx -y cloudflared tunnel --url http://localhost:3000 > `"$($script:TunnelLogFile)`" 2>&1"
        $psiTunnel.WorkingDirectory = $ProjectDir
        $psiTunnel.CreateNoWindow = $true
        $psiTunnel.UseShellExecute = $false
        $script:TunnelProc = [System.Diagnostics.Process]::Start($psiTunnel)
    } catch {
        $TxtTunnelStatus.Text = "⚠️ เปิด Cloudflare Tunnel ไม่สำเร็จ (ยังเล่นในวงแลน/เครื่องเดิมได้)"
        $TxtTunnelStatus.Foreground = "#FFB74D"
        Append-Log "WARNING starting cloudflared: $_"
    }

    # Poll server health & tunnel log every 1 second
    $script:Timer = New-Object System.Windows.Threading.DispatcherTimer
    $script:Timer.Interval = [TimeSpan]::FromSeconds(1)
    $script:Timer.Add_Tick({
        # 1) Check local game server health
        if (-not $script:ServerReady -and -not $script:ServerFailed) {
            if ($script:ServerProc -and $script:ServerProc.HasExited) {
                $script:ServerFailed = $true
                $TxtServerStatus.Text = "❌ เซิร์ฟเวอร์เกมปิดตัวลง (ดูสาเหตุในกล่องข้อความด้านล่าง)"
                $TxtServerStatus.Foreground = "#EF5350"
                $errText = Get-Content $script:ServerErrLog -Raw -ErrorAction SilentlyContinue
                $outText = Get-Content $script:ServerOutLog -Raw -ErrorAction SilentlyContinue
                if ($errText) { Append-Log "SERVER ERROR: $errText" }
                if ($outText) { Append-Log "SERVER OUTPUT: $outText" }
            } else {
                try {
                    $resp = Invoke-WebRequest -Uri "http://localhost:3000/api/health" -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
                    if ($resp.StatusCode -eq 200) {
                        $script:ServerReady = $true
                        $TxtServerStatus.Text = "✅ เซิร์ฟเวอร์เกมพร้อมใช้งาน (http://localhost:3000)"
                        $TxtServerStatus.Foreground = "#81C784"
                        $BtnOpen.IsEnabled = $true
                        Append-Log "Game server LIVE at http://localhost:3000"
                        if (-not $script:AutoOpenedBrowser) {
                            $script:AutoOpenedBrowser = $true
                            Append-Log "Opening game in web browser..."
                            Start-Process "http://localhost:3000"
                        }
                    }
                } catch {}
            }
        }

        # 2) Check Cloudflare Tunnel public URL
        if (-not $script:PublicUrl -and (Test-Path $script:TunnelLogFile)) {
            try {
                $fs = [System.IO.File]::Open($script:TunnelLogFile, 'Open', 'Read', 'ReadWrite')
                $sr = New-Object System.IO.StreamReader($fs)
                $content = $sr.ReadToEnd()
                $sr.Close()
                $fs.Close()

                if ($content -match '(https://[a-zA-Z0-9-]+\.trycloudflare\.com)') {
                    $url = $Matches[1]
                    $script:PublicUrl = $url
                    [System.IO.File]::WriteAllText($script:PublicUrlFile, $url, [System.Text.Encoding]::UTF8)
                    $TxtPublicUrl.Text = $url
                    $TxtTunnelStatus.Text = "✅ ออนไลน์แล้ว! ส่งลิงก์ด้านล่างให้เพื่อนได้เลย"
                    $TxtTunnelStatus.Foreground = "#81C784"
                    $BtnCopy.IsEnabled = $true
                    Append-Log "READY! Public URL: $url"
                }
            } catch {}
        }
    })
    $script:Timer.Start()
})

$BtnCopy.Add_Click({
    if ($script:PublicUrl) {
        [System.Windows.Clipboard]::SetText($script:PublicUrl)
        $BtnCopy.Content = "✅ คัดลอกลิงก์แล้ว!"
        Append-Log "Copied link to clipboard: $($script:PublicUrl)"
    }
})

$BtnOpen.Add_Click({
    Start-Process "http://localhost:3000"
})

$BtnStop.Add_Click({
    Stop-AllProcesses
    $window.Close()
})

$window.Add_Closing({
    if ($script:Timer) { $script:Timer.Stop() }
    Stop-AllProcesses
})

$window.ShowDialog() | Out-Null
