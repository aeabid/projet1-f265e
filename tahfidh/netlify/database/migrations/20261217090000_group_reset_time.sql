-- ساعة بداية الأسبوع لكل مجموعة: في يوم اللقاء، عند هذه الساعة يُصفَّر العدّاد ويبدأ الأسبوع الجديد
ALTER TABLE quran_groups ADD COLUMN IF NOT EXISTS reset_time TEXT NOT NULL DEFAULT '00:00';
