-- Restock: add newly received stock to an existing stone.
-- Separate from return slips (goods coming back from a customer), so the two
-- stay distinguishable in the item history.
-- Safe to re-run. Does not touch existing data.

create or replace function public.restock_stone(
  p_stone_id uuid,
  p_quantity numeric,
  p_note text default ''
)
returns public.stones
language plpgsql
security definer set search_path = public
as $$
declare
  v_stone public.stones;
  v_note text := trim(coalesce(p_note, ''));
  v_user_email text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  if p_quantity is null or p_quantity <= 0 or p_quantity in ('NaN'::numeric, 'Infinity'::numeric) then
    raise exception 'restock quantity must be greater than 0';
  end if;

  select email into v_user_email from public.profiles where id = auth.uid();

  -- Relative update, so a dispatch happening at the same moment is never overwritten
  update public.stones
    set quantity = quantity + p_quantity
    where id = p_stone_id
    returning * into v_stone;

  if v_stone.id is null then
    raise exception 'stone not found';
  end if;

  insert into public.stock_logs (stone_id, stone_name, field, old_value, new_value, user_id, user_email)
  values (
    v_stone.id, v_stone.name, 'quantity',
    (v_stone.quantity - p_quantity)::text,
    v_stone.quantity::text || ' (restock' || case when v_note <> '' then ': ' || v_note else '' end || ')',
    auth.uid(), v_user_email
  );

  return v_stone;
end;
$$;

revoke execute on function public.restock_stone(uuid, numeric, text) from public, anon;
grant execute on function public.restock_stone(uuid, numeric, text) to authenticated;
