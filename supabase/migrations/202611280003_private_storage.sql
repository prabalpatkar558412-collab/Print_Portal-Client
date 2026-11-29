-- No browser upload/download policies: the service server verifies owner, status and expiry first.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('documents','documents',false,2000000,array['application/pdf','image/png','image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
