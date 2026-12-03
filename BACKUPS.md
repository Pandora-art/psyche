# Бэкапы версий

Каждая выпущенная версия сохраняется в двух местах:

1. **GitHub Releases** — постоянное хранилище, доступное с любого устройства
2. **Локальная папка `backups/`** рядом с рабочим пространством — на случай,
   если понадобится версия без интернета

Файлы сборок в репозиторий не коммитятся (исключены в `.gitignore`):
GitHub Release и так служит архивом.

## Где что лежит

```
backups/
├── v1.0.0/
│   ├── Psyche-macOS.dmg
│   └── Psyche-Windows.zip
└── v1.1.0/
    ├── Psyche-macOS.dmg
    └── Psyche-Windows.zip
```

## Контрольные суммы

SHA-256. Сверяйте после скачивания или копирования:

```bash
shasum -a 256 Psyche-macOS.dmg
```

### v1.1.0 — 3 декабря 2026

| Файл | Размер | SHA-256 |
|---|---|---|
| `Psyche-macOS.dmg` | 3,8 МБ | `a08e96caa89ff2863e280ed2b0e2713715a6c44d4109c5433bb870e533683bed` |
| `Psyche-Windows.zip` | 155 МБ | `edb17357f65143f060b6862b51354f313905715d09cd1d61c4273c5c079dfe8c` |

### v1.0.0 — 1 декабря 2026

| Файл | Размер | SHA-256 |
|---|---|---|
| `Psyche-macOS.dmg` | 3,8 МБ | `3729214e05cee8e85fe16e2dcfd32aec272e7cec5a97e76d90546042b716aee3` |
| `Psyche-Windows.zip` | 158 МБ | `1948bb667f82a0a8745dbd21c1e9a780bc7b8370198a2cff11ef7f0a1f3b2103` |

Суммы v1.0.0 совпадают с теми, что опубликованы в GitHub Release — копии
проверены.

## Ссылки на релизы

- v1.1.0 — https://github.com/Pandora-art/psyche/releases/tag/v1.1.0
- v1.0.0 — https://github.com/Pandora-art/psyche/releases/tag/v1.0.0

## Как сделать бэкап новой версии

После `./обновить.command`:

```bash
cd ~/Documents/deepseek-harness/default-workspace
VER=$(cat psyapp_swift/VERSION)
mkdir -p backups/v$VER
cp "Психея — готовые программы/Психея-macOS.dmg"  "backups/v$VER/Psyche-macOS.dmg"
cp "Психея — готовые программы/Психея-Windows.zip" "backups/v$VER/Psyche-Windows.zip"
shasum -a 256 backups/v$VER/* > backups/v$VER/SHA256SUMS.txt
```

Затем добавить строку в таблицу выше и приложить сборки к релизу на GitHub.
