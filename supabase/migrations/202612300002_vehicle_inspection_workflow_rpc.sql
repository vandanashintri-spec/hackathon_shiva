create or replace function public.create_vehicle_inspection_workflow(
  p_checkpost_id uuid,
  p_registration_number text,
  p_vehicle_category text,
  p_make text,
  p_model text,
  p_model_year integer,
  p_color text,
  p_persons jsonb,
  p_documents jsonb,
  p_cash_findings jsonb,
  p_goods_findings jsonb
)
returns table (
  inspection_id uuid,
  vehicle_id uuid,
  reference_number text,
  status text
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_created record;
  v_item jsonb;
  v_person_id uuid;
  v_person_ids uuid[] := array[]::uuid[];
  v_person_types text[] := array[]::text[];
  v_subject_type text;
  v_subject_id uuid;
  v_person_index integer;
begin
  select * into v_created
  from public.create_vehicle_inspection(
    p_checkpost_id,
    p_registration_number,
    p_vehicle_category,
    p_make,
    p_model,
    p_model_year,
    p_color
  );

  for v_item in select value from jsonb_array_elements(coalesce(p_persons, '[]'::jsonb)) as person(value) loop
    insert into public.inspection_persons (
      inspection_id, person_type, display_name, date_of_birth, gender,
      phone_number, identity_document_type, identity_document_reference,
      seat_or_position, remarks
    ) values (
      v_created.inspection_id,
      v_item->>'person_type',
      nullif(btrim(v_item->>'display_name'), ''),
      nullif(v_item->>'date_of_birth', '')::date,
      nullif(btrim(v_item->>'gender'), ''),
      nullif(btrim(v_item->>'phone_number'), ''),
      nullif(btrim(v_item->>'identity_document_type'), ''),
      nullif(btrim(v_item->>'identity_document_reference'), ''),
      nullif(btrim(v_item->>'seat_or_position'), ''),
      nullif(btrim(v_item->>'remarks'), '')
    ) returning id into v_person_id;
    v_person_ids := array_append(v_person_ids, v_person_id);
    v_person_types := array_append(v_person_types, v_item->>'person_type');
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_documents, '[]'::jsonb)) as document(value) loop
    v_subject_type := v_item->>'subject_type';
    if v_subject_type = 'vehicle' then
      v_subject_id := v_created.vehicle_id;
    else
      v_person_index := coalesce(nullif(v_item->>'person_index', '')::integer, -1);
      if v_person_index < 0 or v_person_index >= coalesce(array_length(v_person_ids, 1), 0) then
        raise exception 'A document references a person that was not included in this inspection.' using errcode = '23514';
      end if;
      if v_person_types[v_person_index + 1] <> v_subject_type then
        raise exception 'A document subject type does not match the selected person.' using errcode = '23514';
      end if;
      v_subject_id := v_person_ids[v_person_index + 1];
    end if;

    insert into public.document_checks (
      inspection_id, subject_type, subject_id, document_type,
      document_reference, issuing_authority, issue_date, expiry_date,
      check_status, checked_by, remarks
    ) values (
      v_created.inspection_id, v_subject_type, v_subject_id,
      btrim(v_item->>'document_type'),
      nullif(btrim(v_item->>'document_reference'), ''),
      nullif(btrim(v_item->>'issuing_authority'), ''),
      nullif(v_item->>'issue_date', '')::date,
      nullif(v_item->>'expiry_date', '')::date,
      v_item->>'check_status', auth.uid(),
      nullif(btrim(v_item->>'remarks'), '')
    );
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_cash_findings, '[]'::jsonb)) as cash(value) loop
    insert into public.cash_findings (
      inspection_id, currency_code, estimated_amount,
      cash_source_description, quantity_reference, recorded_by, notes
    ) values (
      v_created.inspection_id, upper(v_item->>'currency_code'),
      nullif(v_item->>'estimated_amount', '')::numeric,
      nullif(btrim(v_item->>'cash_source_description'), ''),
      nullif(btrim(v_item->>'quantity_reference'), ''), auth.uid(),
      nullif(btrim(v_item->>'notes'), '')
    );
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_goods_findings, '[]'::jsonb)) as goods(value) loop
    insert into public.goods_findings (
      inspection_id, category, description, quantity, unit,
      estimated_value, currency_code, origin_reference,
      destination_reference, custody_reference, seal_reference, recorded_by
    ) values (
      v_created.inspection_id,
      nullif(btrim(v_item->>'category'), ''),
      btrim(v_item->>'description'),
      nullif(v_item->>'quantity', '')::numeric,
      nullif(btrim(v_item->>'unit'), ''),
      nullif(v_item->>'estimated_value', '')::numeric,
      nullif(upper(v_item->>'currency_code'), ''),
      nullif(btrim(v_item->>'origin_reference'), ''),
      nullif(btrim(v_item->>'destination_reference'), ''),
      nullif(btrim(v_item->>'custody_reference'), ''),
      nullif(btrim(v_item->>'seal_reference'), ''),
      auth.uid()
    );
  end loop;

  return query
    select v_created.inspection_id, v_created.vehicle_id,
           v_created.reference_number, v_created.status;
end;
$$;

revoke all on function public.create_vehicle_inspection_workflow(
  uuid, text, text, text, text, integer, text, jsonb, jsonb, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.create_vehicle_inspection_workflow(
  uuid, text, text, text, text, integer, text, jsonb, jsonb, jsonb, jsonb
) to authenticated;
