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
      else
        xyz:RemoveCounter(0,1,1,0x40)
        xyz:RemoveCounter(0,1,xyz:GetCounter(1),0x40)
      end
    end)
    card:RegisterEffect(effect)
  end
end)
Duel.RegisterEffect(setup,0)
