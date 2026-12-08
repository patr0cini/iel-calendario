-- New liturgy order (2026-12-08): "Leitura e oração" becomes two moments,
-- "Leitura bíblica" (with the scripture) and "Oração", with "Adoração" in
-- between. Existing rows move to "leitura"; the same person is copied to
-- "oracao", since they used to do both.

insert into service_moments (service_id, moment, person_id)
select service_id, 'oracao', person_id
from service_moments
where moment = 'leitura_oracao' and person_id is not null
on conflict (service_id, moment) do nothing;

update service_moments set moment = 'leitura'
where moment = 'leitura_oracao'
  and not exists (
    select 1 from service_moments o
    where o.service_id = service_moments.service_id and o.moment = 'leitura'
  );
