# IMD Gridded Rainfall Data Drop Folder (`data/gridded_imd/`)

Place your large gridded CSV files (e.g., 22 GB IMD 0.25° daily gridded rainfall CSV) in this folder — **no need to attach them in chat**.

## How to upload without using the chat prompt
1. **Recommended (Fastest — 1–2 min for 22 GB):** Open the **Gridded Data Folder** page in the app sidebar and select **Fast Local Browser Pre-Aggregation**. Your browser streams the 22 GB file locally in 8 MB slices (no multi-hour upload) and saves a compact (< 2 MB) aggregated gridded summary directly into `data/gridded_imd/`.
2. **Full Raw File Upload:** On the **Gridded Data Folder** page, select **Resumable Chunked Upload (8 MB chunks)** to upload the entire raw CSV directly into `data/gridded_imd/` with pause/resume and automatic chunk retry.

Once your file appears in `data/gridded_imd/`, tell the assistant in chat (e.g., *"Integrate the gridded file in data/gridded_imd"*), and it will stream-process the file directly from disk in constant memory.
