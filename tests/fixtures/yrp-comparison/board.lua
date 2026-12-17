-- The first adjust installs two public monsters through normal engine moves.
-- Their mandatory effects respond to the same draw, one per controller.
local setup=Effect.GlobalEffect()
setup:SetType(0x802) -- FIELD | CONTINUOUS
setup:SetCode(1040) -- EVENT_ADJUST
setup:SetOperation(function(effect)
  effect:Reset()
  local xyz=Duel.CreateToken(0,90000101)
  local other=Duel.CreateToken(1,89631139)
  Duel.MoveToField(xyz,0,0,4,1,true,4)
  Duel.MoveToField(other,1,1,4,1,true,8)
  xyz:CompleteProcedure()
  local material=Duel.CreateToken(0,46986414)
  Duel.Overlay(xyz,Group.FromCards(material))
  local equip=Duel.CreateToken(0,46986414)
  Duel.MoveToField(equip,0,0,8,1,true,2)
  Duel.Equip(0,equip,xyz,true)
  local limit=Effect.CreateEffect(equip)
  limit:SetType(1)
  limit:SetCode(76) -- EQUIP_LIMIT
  limit:SetValue(function(_,target) return target==xyz end)
  equip:RegisterEffect(limit)
  xyz:EnableCounterPermit(1)
  for p,card in ipairs({xyz,other}) do
    local effect=Effect.CreateEffect(card)
    effect:SetType(0x202) -- FIELD | TRIGGER_F
    effect:SetRange(4)
    effect:SetCode(1110) -- EVENT_DRAW
    effect:SetCountLimit(1)
    if card==xyz then
      effect:SetProperty(0x10) -- CARD_TARGET
      effect:SetTarget(function(e,tp,eg,ep,ev,re,r,rp,chk)
        if chk==0 then return true end
        Duel.SetTargetCard(other)
      end)
    end
    effect:SetOperation(function()
      if card==other then
        -- The resolving link and a second copy briefly share a shuffled hand.
        local copy=Duel.CreateToken(1,other:GetCode())
        Duel.SendtoHand(Group.FromCards(copy,other),1,0x40)
        Duel.ShuffleHand(1)
        Duel.SendtoGrave(other,0x40)
        Duel.SendtoDeck(other,1,1,0x40) -- bottom
        Duel.ShuffleDeck(1)
        xyz:AddCounter(1,3)
        for _,stat in ipairs({100,104}) do -- UPDATE_ATTACK / UPDATE_DEFENSE
          local statEffect=Effect.CreateEffect(card)
          statEffect:SetType(1)
          statEffect:SetCode(stat)
          statEffect:SetValue(400)
          statEffect:SetReset(0x40000000+0x200) -- RESET_PHASE | PHASE_END
          xyz:RegisterEffect(statEffect)
        end
      elseif equip:IsLocation(8) then
        -- The graveyard still reports the target until this link finishes.
        Duel.SendtoGrave(equip,0x40)
      elseif xyz:GetCounter(1)>0 then
        Duel.ShuffleHand(0) -- the sole card stays in the same slot
        local first=Duel.CreateToken(0,46986414)
        local second=Duel.CreateToken(0,90000102)
        Duel.SendtoHand(Group.FromCards(first,second),0,0x40)
        Duel.ShuffleHand(0)
        Duel.ShuffleDeck(0)
        xyz:RemoveCounter(0,1,1,0x40)
        Duel.ShuffleExtra(0) -- only the original Xyz copy remains in slot 0
        xyz:RemoveCounter(0,1,xyz:GetCounter(1),0x40)
        Duel.SendtoDeck(xyz,0,1,0x40) -- the resolving Xyz returns to Extra
        local host=Duel.CreateToken(0,90000101)
        Duel.SendtoDeck(host,0,1,0x40)
        Duel.Overlay(host,Group.FromCards(xyz))
      end
    end)
    card:RegisterEffect(effect)
  end
  -- Link 4 negates link 3. The engine skips its solve message and
  -- proceeds straight to link 2, leaving both original triggers active.
  for i,card in ipairs({other,xyz}) do
    local quick=Effect.CreateEffect(card)
    quick:SetType(0x402) -- FIELD | QUICK_F
    quick:SetRange(4)
    quick:SetCode(1027) -- EVENT_CHAINING
    quick:SetCondition(function(e,tp,eg,ep,ev) return ev==i+1 end)
    quick:SetOperation(function()
      if i==2 then Duel.NegateActivation(3) end
    end)
    card:RegisterEffect(quick)
  end
end)
Duel.RegisterEffect(setup,0)
