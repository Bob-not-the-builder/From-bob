  require('dotenv').config({ quiet: true });
  const express = require('express');
  const Anthropic = require('@anthropic-ai/sdk');
  const path = require('path');

  const app = express();
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '../public')));
  
  app.post('/api/commander', async (req, res) => {
      const { wave, towers, units, enemiesReached } = req.body;
  
      const response = await client.messages.create({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 300,
          messages: [{ 
              role: 'user',
              content: `You are a villainous enemy commander in a tower defense game. 
  Wave ${wave} just ended. The player has these towers: ${JSON.stringify(towers)}.
  Their army units: ${JSON.stringify(units)}.
  Enemies that broke through: ${enemiesReached}.
  
  Respond with a short taunting message (2-3 sentences) analyzing their weakness and hinting at your next wave strategy. Stay in character as a smug villain.`
          }]
      });
  
      res.json({ message: response.content[0].text });
  }); 
          
  app.listen(3000, () => console.log('Server running on http://localhost:3000'));