-- Add the three existing public service profiles missing from the customer
-- request catalog. These remain estimate requests with no pricing or service
-- claims added. Other service records and RLS policies are unchanged.
insert into public.services (id, name, summary, description, display_order, visible)
values
  (
    'hvac-contractor-connections',
    'HVAC — Heating & Air Conditioning',
    'Heating and air-conditioning inquiries for connections to independent licensed HVAC contractors, subject to availability.',
    'Customers may submit HVAC repair, installation, heat pump, mini-split and maintenance inquiries. Work is performed by independent licensed HVAC contractors, subject to availability. Customers contract with and pay the contractor directly. Ogreena does not perform HVAC work.',
    13,
    true
  ),
  (
    'mattress-cleaning',
    'Mattress Cleaning',
    'Residential mattress cleaning for twin, full, queen and king beds.',
    'Residential mattress cleaning. The final service scope is confirmed before work.',
    14,
    true
  ),
  (
    'floor-polishing',
    'Floor Polishing',
    'Estimate requests for suitable hard-floor polishing in residential and commercial properties.',
    'Floor polishing estimate requests for suitable hard-floor surfaces. Material and condition are reviewed before scope or price is confirmed.',
    18,
    true
  )
on conflict (id) do nothing;
