/** The "Copy AI Prompt" templates: what a user pastes into ChatGPT / Claude / Gemini */

export const PROMPT_EN = `Plan a photography-focused trip for me.

Destination: [city / region / country]
Number of days: [number]
Travel dates: [dates or month]
Base / hotel: [area, or "not booked yet"]
I like to shoot: [landscapes, architecture, street, food, wildlife...]
Pace and transport: [relaxed or packed; car, public transport, walking]

Answer as plain text, in this exact shape:

Trip title: ...

Day 1 - short title
1. Place name (city, country)
   Best light: sunrise / morning / golden hour / sunset / blue hour / night / any
   Photo tip: where to stand, what to frame, which focal length
   Notes: tickets, opening hours, how to get there
2. ...

Rules:
- Use real places with their exact official names, so they can be found on a map.
- Order the stops of each day as I would travel them, matching each place to its best light.
- 4 to 7 stops per day, including at least two strong photography viewpoints.
- No introduction and no summary at the end.`;

export const PROMPT_HE = `תכנן לי טיול עם דגש על צילום.

יעד: [עיר / אזור / מדינה]
מספר ימים: [מספר]
תאריכים: [תאריכים או חודש]
בסיס / מלון: [אזור, או "עוד לא הוזמן"]
מה אני אוהב לצלם: [נופים, אדריכלות, רחוב, אוכל, טבע...]
קצב ותחבורה: [רגוע או עמוס; רכב, תחבורה ציבורית, הליכה]

ענה בטקסט רגיל, בדיוק במבנה הזה:

שם הטיול: ...

יום 1 - כותרת קצרה
1. שם המקום (שם רשמי באנגלית, עיר, מדינה)
   האור הטוב ביותר: זריחה / בוקר / שעת זהב / שקיעה / שעה כחולה / לילה / כל שעה
   טיפ צילום: איפה לעמוד, מה לתפוס בפריים, איזה אורך מוקד
   הערות: כרטיסים, שעות פתיחה, איך מגיעים
2. ...

כללים:
- רק מקומות אמיתיים, עם השם הרשמי המדויק, כדי שאפשר יהיה למצוא אותם במפה.
- סדר את התחנות בכל יום לפי סדר הנסיעה, והתאם כל מקום לאור הטוב ביותר שלו.
- 4 עד 7 תחנות ביום, כולל לפחות שתי נקודות תצפית חזקות לצילום.
- בלי הקדמה ובלי סיכום בסוף.`;
