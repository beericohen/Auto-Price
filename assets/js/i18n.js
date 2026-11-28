/**
 * Hebrew display texts for values that come from the dataset.
 * The values themselves stay in English because the model was trained on them (e.g. "Diesel");
 * these tables are only used to show a Hebrew label next to them. Exposed as window.HE.
 */
window.HE = {
  fuel: { Diesel: "דיזל", Electro: "חשמלי", Gasoline: "בנזין", Hybrid: "היברידי", Plug: "פלאג־אין היברידי" },
  transmission: { Automatic: "אוטומטית", Manual: "ידנית", Robotic: "רובוטית", Variable: "משתנה רציף (CVT)" },
  drive_type: { AWD: "הנעה כפולה (AWD)", FWD: "הנעה קדמית (FWD)", RWD: "הנעה אחורית (RWD)" },

  // Names on the "feature importance" chart (the keys are the feature names that export_model.py writes)
  importance: {
    model: "דגם", submodel: "רמת גימור / תת־דגם", manufacturer: "יצרן", fuel: "סוג דלק",
    transmission: "תיבת הילוכים", drive_type: "סוג הנעה", year: "שנה", mileage: "קילומטראז'",
    horsepower: "כוח סוס", km_per_year: "קילומטראז' לשנה", engine_liters: "נפח מנוע", hand: "יד"
  },

  // How well the dataset covers the chosen car (the levels are decided in model.js, coverage())
  coverage: { High: "גבוהה", Medium: "בינונית", Limited: "מוגבלת" },

  // Explains how the feature importance percentages were calculated (same method as in export_model.py)
  importanceMethod:
    "סכום גדלי המשקלים המוחלטים של שכבת הקלט לכל מאפיין (קבוצות one-hot מאוחדות), בממוצע על כל הרשתות ומנורמל ל-100%. משקף את רגישות הרשת המאומנת לכל מאפיין — לא פירוק SHAP או פירוק בשקלים."
};
