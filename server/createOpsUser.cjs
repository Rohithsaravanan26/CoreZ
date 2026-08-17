const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

async function main() {
  console.log('Creating Ops user...');
  const email = 'ops@corez.com';
  const password = 'OpsPassword!123';
  
  // 1. Create user in Supabase Auth
  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      role: 'ops',
      full_name: 'Operations Command'
    }
  });

  let userId = authData?.user?.id;

  if (authError) {
    if (authError.message.includes('already exists') || authError.status === 422) {
      console.log('User already exists in auth. Fetching user ID...');
      const { data: users, error: listError } = await supabase.auth.admin.listUsers();
      if (listError) return console.error(listError);
      const existingUser = users.users.find(u => u.email === email);
      if (existingUser) {
          userId = existingUser.id;
          console.log('Found existing user ID:', userId);
      }
    } else {
      console.error('Error creating user:', authError);
      return;
    }
  }

  if (!userId) {
      console.error('Failed to determine user ID.');
      return;
  }

  console.log('Upserting user into profiles table...');

  // 2. Insert/Update profiles table
  const { error: profileError } = await supabase.from('profiles').upsert({
    id: userId,
    email,
    role: 'ops',
    full_name: 'Operations Command',
    is_ops: true
  });

  if (profileError) {
    console.error('Error inserting profile:', profileError);
  } else {
    console.log('Ops user successfully created in auth and profiles.');
    console.log('Email:', email);
    console.log('Password:', password);
  }
}

main();
