# Gymnasyum Pulse — Customer Retention Risk

Prototipe sistem pemantauan risiko retensi pelanggan (*Customer Engagement Dashboard*) untuk UMKM **Gymnasyum** (layanan *gym* dan *private coaching*), dikembangkan oleh Tim Capstone **A26-CS303** (Asah 2026).

---

## 1. Permasalahan yang Diselesaikan oleh Model AI

Gymnasyum menghadapi kendala dalam mengidentifikasi pelanggan yang mulai kurang aktif dan berisiko berhenti menggunakan layanan (*churn*). Sebelumnya, data aktivitas pelanggan—seperti tingkat kehadiran (*attendance*), riwayat penjadwalan ulang (*reschedule*), sisa penggunaan paket, serta riwayat kontak admin—belum diolah secara terpadu sehingga identifikasi pelanggan yang perlu dihubungi masih bergantung pada pengamatan manual.

Untuk menjawab masalah tersebut, komponen AI pada proyek ini menyelesaikan dua hal utama:

1. **Pemeringkatan Risiko Retensi Pelanggan (Machine Learning)**
   - Model Logistic Regression mengolah **20 fitur perilaku pelanggan** hingga batas waktu pengamatan (*cutoff* 31 Maret 2025) untuk memprediksi kebutuhan *follow-up* pada horizon 27 hari berikutnya (1–27 April 2025).
   - Keluaran berupa skor probabilitas yang dipetakan ke tiga tier prioritas: **Active** (`< 50%`), **Need Attention** (`50%–74%`), dan **At Risk** (`≥ 75%`), disertai **8 aturan heuristik** sebagai bukti pendukung yang mudah dibaca admin.
   - **Evaluasi pada *test set* (600 data uji):** **F1-score 0,7633**, **Macro F1 0,6387**, **PR-AUC 0,8348** (baseline proporsi kelas 1: `0,630`), **Recall 0,8148**, **Precision 0,7179**, **ROC-AUC 0,7241**, **Balanced Accuracy 0,6349**, dan **Accuracy 0,6817** *(detail pemeriksaan ketidakseimbangan kelas dan hyperparameter tuning terdokumentasi lengkap di [`modeling/README.md`](modeling/README.md))*.
   - **Batasan:** Model dilatih pada **data sintetis** (bukan data pelanggan nyata Gymnasyum) dan diposisikan sebagai **alat bantu prioritas pemantauan**, bukan keputusan final atau bukti prediksi *churn* nyata.

2. **Penyusunan Draf Pesan Follow-up (Generative AI)**
   - Layanan FastAPI memanfaatkan model **Gemini (`gemini-3.5-flash-lite`)** untuk menyusun draf pesan WhatsApp berbahasa Indonesia yang sopan dan kontekstual sesuai tier risiko serta sinyal aktivitas pelanggan.
   - Dilengkapi *guardrail* pada *prompt* agar tidak mengarang data, menyebut istilah teknis/probabilitas, atau menjanjikan promo, serta memiliki *fallback* templat berbasis aturan apabila API tidak tersedia. Seluruh draf wajib ditinjau dan dapat disunting admin sebelum dikirim.

---

## 2. Sumber Data, API, dan Library yang Digunakan

### A. Sumber Data & Dataset
| Item | Keterangan | Sumber |
|---|---|---|
| Dataset utama (`data_dummy/`, `data_ready/modeling_df.csv`) | 3.000 pelanggan sintetis dengan 20 fitur prediktor dan target `needs_follow_up`. Tidak memuat identitas pelanggan nyata. | Dihasilkan secara internal melalui `scripts/generate_dummy_data.py` (lihat dokumentasi di [data_ready/README.md](data_ready/README.md)) |
| Dataset referensi awal (`data_raw/`) | `DadosV3.csv`, `daily_gym_attendance_workout_data.csv`, `Gym Membership Analysis.xlsx`, `gym_churn_us.csv` (digunakan sebagai referensi eksplorasi awal pola gym/churn). | Dataset publik/eksternal di folder `data_raw/` *(lengkapi tautan spesifik Kaggle/sumber publik masing-masing berkas jika diperlukan untuk atribusi lisensi)* |

### B. API & Layanan Eksternal
| Layanan | Fungsi | Sumber |
|---|---|---|
| **Google Gemini API** (`gemini-3.5-flash-lite`) | Menghasilkan draf pesan *follow-up* per pelanggan pada layanan `fastapi/api.py` melalui environment variable `GEMINI_API_KEY`. | [Google AI for Developers (Gemini API)](https://ai.google.dev/) |

### C. Library & Framework
| Bagian | Library / Framework | Fungsi | Sumber |
|---|---|---|---|
| **Data Science & Modeling** (`modeling/`, `scripts/`, `dashboard/`) | `pandas`, `numpy`, `scikit-learn`, `joblib`, `matplotlib`, `streamlit` | Pengolahan data, *feature engineering*, pelatihan & serialisasi model (`risk_model.joblib`), visualisasi, serta dasbor prototipe Streamlit. | [PyPI](https://pypi.org/) / [scikit-learn](https://scikit-learn.org/) / [Streamlit](https://streamlit.io/) |
| **Gen AI Service** (`fastapi/`) | `fastapi`, `uvicorn`, `pydantic`, `google-genai` | REST API Python untuk generasi draf *follow-up* dengan Gemini dan validasi skema request/response. | [FastAPI](https://fastapi.tiangolo.com/) / [Google GenAI Python SDK](https://pypi.org/project/google-genai/) |
| **Backend API** (`backend/`) | `Node.js` (`node:sqlite`), `express`, `cors`, `joi`, `supertest` | REST API CRUD pelanggan, penyimpanan SQLite (`gymnasyum.db`), validasi input, *live scoring* model (`model.json`), dan pengujian API. | [Node.js](https://nodejs.org/) / [npm](https://www.npmjs.com/) |
| **Frontend Web** (`frontend/`) | `React` (19), `react-dom`, `TypeScript`, `Vite`, `axios`, `lucide-react`, `xlsx` (SheetJS) | Antarmuka dasbor 4 halaman (*Overview*, *Customers*, *Follow-ups*, *Activity*), komunikasi API, ikon UI, dan ekspor data ke Excel (`.xlsx`). | [React](https://react.dev/) / [Vite](https://vite.dev/) / [SheetJS](https://sheetjs.com/) |

---

## 3. Struktur Proyek & Dokumentasi Modul

- [`modeling/README.md`](modeling/README.md) — Dokumentasi pelatihan model Logistic Regression, pemeriksaan ketidakseimbangan kelas, dan hasil *hyperparameter tuning*.
- [`backend/README.md`](backend/README.md) — Dokumentasi Express REST API, skema SQLite, dan pengujian (`node --test`).
- [`frontend/README.md`](frontend/README.md) — Dokumentasi aplikasi web React, halaman, aturan risiko, dan desain UI.
- [`fastapi/README.md`](fastapi/README.md) — Dokumentasi layanan FastAPI untuk generasi draf *follow-up* Gemini.
- [`dashboard/README.md`](dashboard/README.md) — Dokumentasi prototipe dasbor Streamlit.
- [`data_ready/README.md`](data_ready/README.md) — Dokumentasi dataset terproses, *cutoff/horizon*, pencegahan *data leakage*, dan keterbatasan data sintetis.
