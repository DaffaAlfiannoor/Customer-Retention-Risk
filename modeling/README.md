# Modeling: Prediksi `needs_follow_up`

Model: Logistic Regression dengan pipeline preprocessing (StandardScaler untuk fitur numerik dan OneHotEncoder untuk `package_type`). Kode ada di `modeling/modeling.ipynb`.

## 1. Pemeriksaan & Penanganan Ketidakseimbangan Kelas

**Distribusi kelas.** Bagian 5 notebook menampilkan jumlah dan proporsi kelas `needs_follow_up` (0 vs 1) pada seluruh data, data latih, dan data uji, beserta grafiknya. Split memakai `stratify=y`, sehingga proporsi kelas sama di train dan test.

| Data | Kelas 0 | Kelas 1 | Proporsi kelas 1 |
|---|---|---|---|
| Train | 888 | 1.512 | 63,0% |
| Test | 222 | 378 | 63,0% |

**Standar vs. `class_weight="balanced"`.** Bagian 6 melatih dua model pada data latih yang sama dan mengevaluasinya pada test set (threshold 0.50). Rasio kelas `0 : 1` pada data latih adalah `0.59 : 1` (kelas 0 sebagai minoritas 37% dan kelas 1 sebagai mayoritas 63%). Karena itu, `class_weight="balanced"` menghukum kesalahan pada kelas 0 lebih berat saat training.

| Metrik | Standar | `balanced` | Selisih |
|---|---|---|---|
| F1 (kelas 1) | 0,7633 | 0,6862 | -0,0771 |
| Macro F1 | 0,6387 | 0,6365 | -0,0021 |
| PR-AUC | 0,8348 | 0,8344 | -0,0004 |
| Recall (kelas 1) | 0,8148 | 0,6190 | -0,1958 |
| Precision (kelas 1) | 0,7179 | 0,7697 | +0,0518 |
| ROC-AUC | 0,7241 | 0,7235 | -0,0006 |
| Balanced Accuracy | 0,6349 | 0,6519 | +0,0170 |
| Accuracy | 0,6817 | 0,6433 | -0,0383 |

**Kesimpulan penanganan ketidakseimbangan kelas:**
- `class_weight="balanced"` menaikkan **Balanced Accuracy** (`0,6349` → `0,6519`) dan **Precision** kelas 1 (`0,7179` → `0,7697`), tetapi menurunkan **Recall** kelas 1 secara signifikan (`0,8148` → `0,6190`) dan **F1** kelas 1 (`0,7633` → `0,6862`).
- ROC-AUC dan PR-AUC hampir tidak berubah karena dihitung dari urutan probabilitas.
- Ringkasan kuantitatif tersimpan di `modeling/imbalance_comparison.csv`.
- Karena tujuan bisnis adalah menangkap sebanyak mungkin pelanggan yang membutuhkan *follow-up* (meminimalkan kasus terlewat / menjaga Recall dan F1 kelas 1 tetap tinggi), model **standar (`class_weight=None`) dipertahankan**.

## 2. Peningkatan Kinerja via Hyperparameter Tuning

Bagian 7 memakai `GridSearchCV` dengan `StratifiedKFold` (5 fold, `shuffle=True`) hanya pada data latih, sehingga test set tetap bersih.

| Parameter | Nilai yang dicoba |
|---|---|
| `C` | 0.01, 0.1, 1, 10, 100 |
| `penalty` | `l1`, `l2` (solver `liblinear`) |
| `class_weight` | `None`, `balanced` |

Model dipilih berdasarkan **F1 kelas 1** (`refit="f1"`). Metrik lain (Macro F1, PR-AUC, Recall, ROC-AUC, Balanced Accuracy) ikut dicatat di `cv_results_` sebagai pembanding.

Parameter terbaik: `C = 10`, `penalty = 'l1'`, `class_weight = None`, `solver = 'liblinear'` (F1 rata-rata CV terbaik: `0,763`).

**Test set, sebelum vs. sesudah tuning** (Bagian 8):

| Metrik | Sebelum tuning | Sesudah tuning | Selisih |
|---|---|---|---|
| F1 (kelas 1) | 0,7633 | 0,7633 | 0,0000 |
| Macro F1 | 0,6387 | 0,6387 | 0,0000 |
| PR-AUC | 0,8348 | 0,8346 | -0,0002 |
| Recall (kelas 1) | 0,8148 | 0,8148 | 0,0000 |
| Precision (kelas 1) | 0,7179 | 0,7179 | 0,0000 |
| ROC-AUC | 0,7241 | 0,7239 | -0,0002 |
| Balanced Accuracy | 0,6349 | 0,6349 | 0,0000 |
| Accuracy | 0,6817 | 0,6817 | 0,0000 |

**Pengaruh tuning:**
- Kinerja model pada *test set* sebelum dan sesudah *tuning* hampir identik (F1, Macro F1, Recall, Precision, dan Balanced Accuracy tetap sama; PR-AUC dan ROC-AUC hanya berselisih `-0,0002`).
- Hal ini wajar untuk Logistic Regression pada 20 fitur yang sudah terstandarisasi karena model linear sudah dekat dengan titik optimum sejak parameter standar (`C = 1`).
- F1 rata-rata CV (`0,763`) hampir sama persis dengan F1 *test set* (`0,7633`), yang menunjukkan model stabil dan tidak mengalami *overfitting* terhadap data latih.
- Ringkasan tersimpan di `modeling/tuning_comparison.csv`.

Model hasil tuning (`best_estimator_`) disimpan sebagai `risk_model.joblib`, dan parameter terbaiknya dicatat di `feature_columns.json`.

## Catatan
- Ambang tier (`0.50` dan `0.70`) adalah asumsi prototype, bukan label asli dataset. Bila `class_weight="balanced"` terpilih, probabilitas menjadi lebih tinggi daripada model standar, sehingga ambang tier perlu ditinjau ulang.
- Test set hanya dipakai untuk evaluasi akhir, bukan untuk memilih parameter.
