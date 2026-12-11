import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface CreateUserPayload {
  email?: string
  fullName?: string
  locationCode?: string
  roleCodes?: string[]
  employeeNumber?: string | null
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return json(405, { error: 'Method not allowed.' })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const defaultPassword = Deno.env.get('DEFAULT_USER_PASSWORD')

  if (!supabaseUrl || !anonKey || !serviceRoleKey || !defaultPassword) {
    console.error('[admin-create-user] missing Supabase environment')
    return json(500, { error: 'Server configuration is incomplete.' })
  }

  const authorization = request.headers.get('Authorization')

  if (!authorization) {
    return json(401, { error: 'Authentication required.' })
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: {
      headers: {
        Authorization: authorization,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const {
    data: { user: caller },
    error: callerError,
  } = await callerClient.auth.getUser()

  if (callerError || !caller) {
    return json(401, { error: 'Invalid or expired session.' })
  }

  const { data: isAdmin, error: adminCheckError } = await callerClient.rpc(
    'is_platform_admin',
  )

  if (adminCheckError) {
    console.error('[admin-create-user] admin check failed', {
      code: adminCheckError.code,
      message: adminCheckError.message,
    })
    return json(403, { error: 'Unable to verify admin access.' })
  }

  if (!isAdmin) {
    return json(403, { error: 'Admin access is required.' })
  }

  let payload: CreateUserPayload

  try {
    payload = await request.json()
  } catch {
    return json(400, { error: 'Invalid JSON body.' })
  }

  const email = String(payload.email ?? '').trim().toLowerCase()
  const fullName = String(payload.fullName ?? '').trim()
  const locationCode = String(payload.locationCode ?? '').trim().toUpperCase()
  const employeeNumber = payload.employeeNumber
    ? String(payload.employeeNumber).trim()
    : null
  const requestedRoles = Array.from(
    new Set(
      (Array.isArray(payload.roleCodes) ? payload.roleCodes : ['employee'])
        .map((role) => String(role).trim().toLowerCase())
        .filter(Boolean),
    ),
  )

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(400, { error: 'Enter a valid email address.' })
  }

  if (!fullName) {
    return json(400, { error: 'Full name is required.' })
  }

  if (!locationCode) {
    return json(400, { error: 'Location is required.' })
  }

  if (requestedRoles.length === 0) {
    requestedRoles.push('employee')
  }

  if (
    requestedRoles.includes('noticeboard') &&
    requestedRoles.some((role) => role === 'admin' || role === 'publisher')
  ) {
    return json(400, {
      error: 'Noticeboard accounts cannot be combined with admin or publisher roles.',
    })
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const { data: location, error: locationError } = await callerClient
    .from('locations')
    .select('id, code, name, is_active, is_assignable')
    .eq('code', locationCode)
    .maybeSingle()

  if (locationError) {
    console.error('[admin-create-user] location lookup failed', {
      code: locationError.code,
      message: locationError.message,
    })
    return json(500, {
      error: `Unable to validate the location: ${locationError.message}`,
    })
  }

  if (!location || !location.is_active || !location.is_assignable) {
    return json(400, {
      error: 'Select an active, assignable location.',
    })
  }

  const { data: roleRows, error: roleError } = await callerClient
    .from('roles')
    .select('id, code')
    .in('code', requestedRoles)

  if (roleError) {
    console.error('[admin-create-user] role lookup failed', {
      code: roleError.code,
      message: roleError.message,
    })
    return json(500, { error: 'Unable to validate roles.' })
  }

  const foundRoleCodes = new Set((roleRows ?? []).map((role) => role.code))
  const missingRoles = requestedRoles.filter(
    (role) => !foundRoleCodes.has(role),
  )

  if (missingRoles.length > 0) {
    return json(400, {
      error: `Unknown role${missingRoles.length > 1 ? 's' : ''}: ${missingRoles.join(', ')}`,
    })
  }

  const { data: existingEmployee, error: existingEmployeeError } =
    await callerClient
      .from('employees')
      .select('id')
      .ilike('company_email', email)
      .maybeSingle()

  if (existingEmployeeError) {
    console.error('[admin-create-user] employee lookup failed', {
      code: existingEmployeeError.code,
      message: existingEmployeeError.message,
    })
    return json(500, { error: 'Unable to check existing employees.' })
  }

  if (existingEmployee) {
    return json(409, {
      error: 'An employee with this email already exists.',
    })
  }

  const password = defaultPassword
  const primaryRole =
    requestedRoles.find((role) => role !== 'employee') ?? 'employee'

  const { data: createdUser, error: createUserError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
      },
    })

  if (createUserError || !createdUser.user) {
    return json(400, {
      error: createUserError?.message ?? 'Unable to create the Auth user.',
    })
  }

  const authUserId = createdUser.user.id

  const { data: employeeId, error: provisionError } = await adminClient.rpc(
    'provision_employee',
    {
      target_email: email,
      target_full_name: fullName,
      target_location_code: location.code,
      target_role_code: primaryRole,
      target_employee_number: employeeNumber,
    },
  )

  if (provisionError || !employeeId) {
    console.error('[admin-create-user] provisioning failed', {
      code: provisionError?.code,
      message: provisionError?.message,
    })

    await adminClient.auth.admin.deleteUser(authUserId)
    return json(500, {
      error:
        provisionError?.message ??
        'The employee record could not be created.',
    })
  }

  const extraRoles = requestedRoles.filter(
    (role) => role !== 'employee' && role !== primaryRole,
  )

  if (extraRoles.length > 0) {
    const extraRoleIds = (roleRows ?? [])
      .filter((role) => extraRoles.includes(role.code))
      .map((role) => role.id)

    const { error: extraRoleError } = await callerClient
      .from('employee_roles')
      .insert(
        extraRoleIds.map((roleId) => ({
          employee_id: employeeId,
          role_id: roleId,
        })),
      )

    if (extraRoleError) {
      console.error('[admin-create-user] extra role assignment failed', {
        code: extraRoleError.code,
        message: extraRoleError.message,
      })

      await adminClient.from('profiles').delete().eq('employee_id', employeeId)
      await adminClient
        .from('employee_roles')
        .delete()
        .eq('employee_id', employeeId)
      await adminClient.from('employees').delete().eq('id', employeeId)
      await adminClient.auth.admin.deleteUser(authUserId)

      return json(500, {
        error: 'The additional roles could not be assigned.',
      })
    }
  }

  return json(200, {
    userId: authUserId,
    employeeId,
    email,
    fullName,
    locationCode: location.code,
    roles: requestedRoles,
    temporaryPassword: password,
    mustChangePassword: false,
  })
})
