Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\Operaciones\Documents\Futurity\futurity"

' Limpiar instancias previas y levantar Servidor Web (Waitress), Caddy (HTTPS) y Worker en segundo plano
WshShell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\Users\Operaciones\Documents\Futurity\futurity\iniciar_stack.ps1""", 0, False
