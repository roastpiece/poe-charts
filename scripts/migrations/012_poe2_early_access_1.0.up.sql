UPDATE markets SET league = 'Early Access'
WHERE
    realm = 'poe2'
    AND league = 'Standard'
    AND latest_ts < 1797015600;
UPDATE markets SET league = 'HC Early Access'
WHERE
    realm = 'poe2'
    AND league = 'Hardcore'
    AND latest_ts < 1797015600;