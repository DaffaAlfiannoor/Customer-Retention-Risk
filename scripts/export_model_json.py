import json, joblib, warnings
import sklearn.compose._column_transformer as ct

if not hasattr(ct, "_RemainderColsList"):
    class _RemainderColsList(list): pass
    ct._RemainderColsList = _RemainderColsList

with warnings.catch_warnings():
    warnings.simplefilter("ignore")
    model = joblib.load("risk_model.joblib")

prep = model.named_steps["prep"]
num = prep.transformers_[0][1]          # StandardScaler
cat = prep.transformers_[1][1]          # OneHotEncoder
clf = model.named_steps["clf"]          # LogisticRegression

def camel(s):
    head, *tail = s.split("_")
    return head + "".join(w.capitalize() for w in tail)

json.dump({
    "numericFeatures": [camel(f) for f in prep.transformers_[0][2]],
    "mean": num.mean_.tolist(),
    "scale": num.scale_.tolist(),
    "categories": cat.categories_[0].tolist(),   # Annual, Monthly, Quarterly
    "coef": clf.coef_[0].tolist(),
    "intercept": float(clf.intercept_[0]),
}, open("backend/model.json", "w"), indent=2)