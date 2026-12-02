-- Update the original invitation paragraph wherever it was copied.
-- Preserve the rest of each message and leave custom instructions intact.
do $$
declare
  old_copy constant text := 'Open the competition link or scan the QR code, review the participant rules and disclaimer, and then join as an individual or through your assigned team invitation. Complete activities, earn points, and follow your progress throughout the competition.';
  new_copy constant text := 'Visit https://www.buwellbeingchallenge.com/ and sign in. In Challenges, select Enter code and enter the competition code provided by your organizer. Complete activities, earn points, and follow your progress throughout the competition.';
begin
  update public.platform_templates
  set content = replace(content, old_copy, new_copy),
      updated_at = now()
  where template_key = 'invitation_message'
    and strpos(content, old_copy) > 0;

  update public.competitions
  set email_template = replace(email_template, old_copy, new_copy)
  where strpos(email_template, old_copy) > 0;
end;
$$;
