import { execSync } from 'node:child_process'
import chalk from 'chalk'

const VPS_CONFIG = {
  user: 'timcmadeit',
  host: '65.108.144.95',
  port: 2222,
  dir: '~/executor',
  pm2Name: 'executor'
}

async function run() {
  console.log(chalk.blue('🚀 Starting Deployment Workflow...'))

  try {
    // 1. Build project (optional but good for typecheck)
    console.log(chalk.yellow('📦 Building project...'))
    execSync('bun run build', { stdio: 'inherit' })

    // 2. RSYNC to VPS
    console.log(chalk.yellow('📤 Syncing files to VPS...'))
    const rsyncCmd = `rsync -avz -e "ssh -p ${VPS_CONFIG.port} -o StrictHostKeyChecking=no" \
      --exclude 'node_modules' \
      --exclude '.git' \
      --exclude 'data' \
      --exclude 'logs' \
      --exclude '.env' \
      --exclude 'user-config.json' \
      . ${VPS_CONFIG.user}@${VPS_CONFIG.host}:${VPS_CONFIG.dir}`
    
    execSync(rsyncCmd, { stdio: 'inherit' })

    // 3. Remote bun install and PM2 restart
    console.log(chalk.yellow('🔄 Restarting PM2 process on VPS...'))
    const sshCmd = `ssh -p ${VPS_CONFIG.port} -o StrictHostKeyChecking=no ${VPS_CONFIG.user}@${VPS_CONFIG.host} \
      "cd ${VPS_CONFIG.dir} && ~/.bun/bin/bun install && \
       PATH=\\$PATH:/home/${VPS_CONFIG.user}/.bun/bin pm2 restart ${VPS_CONFIG.pm2Name} --update-env || \
       PATH=\\$PATH:/home/${VPS_CONFIG.user}/.bun/bin pm2 start 'PATH=\\$PATH:/home/${VPS_CONFIG.user}/.bun/bin /home/${VPS_CONFIG.user}/.bun/bin/bun run src/index.ts' --name ${VPS_CONFIG.pm2Name}"`
    
    execSync(sshCmd, { stdio: 'inherit' })

    console.log(chalk.green('✅ Deployment Successful!'))
  } catch (err) {
    console.error(chalk.red('❌ Deployment Failed:'), err)
    process.exit(1)
  }
}

run()
