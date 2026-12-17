# Отчёт партнёру после тура (PDF)

- Заказ: в боте Ops команда `/report` → группа. Бот (4.129+) кладёт задание в очередь.
- Робот: `.github/workflows/rooming-clean.yml` и шаг «Bot queue» в `guide-autopilot.yml` запускают `tools/rooming/run_queue.py`, он вызывает `render.py` и возвращает PDF боту.
- Бот кладёт «Trip report — <группа>.pdf» в папку группы на Диске и присылает файл в Ops.
- Проба на своём компьютере: `python3 render.py job.json out.pdf` (формат задания — в начале `render.py`).
- В отчёте нет цен, телефонов и паспортных данных. `brand: "none"` — без имени и логотипа King Wings.
- Шрифты: Cardo (OFL, `fonts/`), IBM Plex Sans (`tools/fonts/`).
