-- Morning questions 1, 2 and 6: new client wording.
-- Updates only entries that still carry the previous default text, so questions edited by the coach stay untouched.
-- Idempotent: after the first run no entry matches the old text.
UPDATE "MentorQuestionSet"
SET "morning" = (
  SELECT COALESCE(jsonb_agg(
    CASE
      WHEN t.e ->> 'text' = 'Хто я сьогодні?' THEN t.e || jsonb_build_object(
        'text', 'З якими думками я сьогодні прокинулась?',
        'hint', 'Назви першу думку або кілька, чесно й коротко')
      WHEN t.e ->> 'text' = 'Яка я?' THEN t.e || jsonb_build_object(
        'text', 'Які мої найсильніші якості?',
        'hint', 'Наприклад: сильна, впевнена, смілива, рішуча, цілеспрямована')
      WHEN t.e ->> 'text' = 'Чому я гідна мати все це прямо зараз?' THEN t.e || jsonb_build_object(
        'text', 'Якою я обираю бути сьогодні, щоб наблизитися до бажаного життя?',
        'hint', 'Коротка відповідь, без пафосу')
      ELSE t.e
    END ORDER BY t.ord), '[]'::jsonb)
  FROM jsonb_array_elements("morning"::jsonb) WITH ORDINALITY AS t(e, ord)
)
WHERE jsonb_typeof("morning"::jsonb) = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements("morning"::jsonb) AS x(e)
    WHERE x.e ->> 'text' IN ('Хто я сьогодні?', 'Яка я?', 'Чому я гідна мати все це прямо зараз?')
  );
